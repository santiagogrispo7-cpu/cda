import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { reenviarConfirmacion } from "./reenvio-confirmacion-actions";

const headersMock = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({
  headers: headersMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);

const MENSAJE_ENVIADO =
  "Si existe una cuenta pendiente de confirmación con ese correo, te enviamos un nuevo enlace.";
const MENSAJE_RATE_LIMIT = "Demasiados intentos. Esperá unos minutos y volvé a intentar.";

type AuthErrorMock = {
  message?: string;
  status?: number;
  code?: string;
};

function mockSupabase(options: { resendError?: AuthErrorMock | null } = {}) {
  const resend = vi.fn().mockResolvedValue({
    data: {},
    error: options.resendError ?? null,
  });

  createClientMock.mockResolvedValue({ auth: { resend } } as never);
  return { resend };
}

describe("reenviarConfirmacion", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    headersMock.mockReset();
    headersMock.mockResolvedValue(new Headers({ origin: "http://localhost:3000" }));
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    consoleErrorSpy.mockRestore();
  });

  it.each([
    ["vacío", "", "Ingresá tu correo electrónico."],
    ["con formato inválido", "correo-invalido", "Ingresá un correo electrónico válido."],
    ["de 255 caracteres", `${"a".repeat(246)}@club.org`, "El correo electrónico es demasiado largo."],
  ])("rechaza un correo %s sin llamar a Supabase", async (_caso, email, expectedError) => {
    const result = await reenviarConfirmacion({ email });

    expect(result).toEqual({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { email: expectedError },
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("envía el reenvío con callback de confirmación y normaliza el correo", async () => {
    const { resend } = mockSupabase();

    const result = await reenviarConfirmacion({ email: "  ana@club.org  " });

    expect(result).toEqual({ ok: true, message: MENSAJE_ENVIADO });
    expect(resend).toHaveBeenCalledWith({
      type: "signup",
      email: "ana@club.org",
      options: {
        emailRedirectTo: "http://localhost:3000/auth/callback?flujo=confirmacion",
      },
    });
  });

  it("prioriza NEXT_PUBLIC_SITE_URL al construir el callback", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://club.example.org/");
    const { resend } = mockSupabase();

    const result = await reenviarConfirmacion({ email: "ana@club.org" });

    expect(result).toEqual({ ok: true, message: MENSAJE_ENVIADO });
    expect(resend).toHaveBeenCalledWith({
      type: "signup",
      email: "ana@club.org",
      options: {
        emailRedirectTo: "https://club.example.org/auth/callback?flujo=confirmacion",
      },
    });
    expect(headersMock).not.toHaveBeenCalled();
  });

  it("omite emailRedirectTo si no se puede determinar el origen del sitio", async () => {
    headersMock.mockResolvedValue(new Headers());
    const { resend } = mockSupabase();

    const result = await reenviarConfirmacion({ email: "ana@club.org" });

    expect(result).toEqual({ ok: true, message: MENSAJE_ENVIADO });
    expect(resend).toHaveBeenCalledWith({
      type: "signup",
      email: "ana@club.org",
    });
  });

  it.each([
    ["por estado 429", { status: 429 }],
    ["por código de rate limit", { code: "over_email_send_rate_limit" }],
    ["por mensaje de rate limit", { message: "Too many requests" }],
  ])("traduce el límite de intentos %s a un mensaje seguro sin registrar errores", async (_caso, error) => {
    mockSupabase({ resendError: error });

    const result = await reenviarConfirmacion({ email: "ana@club.org" });

    expect(result).toEqual({ ok: false, message: MENSAJE_RATE_LIMIT });
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it.each([
    ["user_not_found", { status: 400, code: "user_not_found", message: "User not found" }],
    ["email_exists", { status: 422, code: "email_exists", message: "Email exists" }],
    [
      "un error inesperado",
      { status: 500, code: "unexpected_failure", message: "Fallo con ana@club.org" },
    ],
  ])("responde de forma genérica sin enumerar cuentas ante %s y registra metadata segura", async (_caso, error) => {
    mockSupabase({ resendError: error });

    const result = await reenviarConfirmacion({ email: "ana@club.org" });

    expect(result).toEqual({ ok: true, message: MENSAJE_ENVIADO });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error al reenviar la confirmación de correo.",
      { status: error.status, code: error.code },
    );
    const logged = JSON.stringify(consoleErrorSpy.mock.calls);
    expect(logged).not.toContain("ana@club.org");
    expect(logged).not.toContain("User not found");
    expect(logged).not.toContain("Email exists");
  });
});
