import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { recuperarSolicitudExpiradaAction } from "./recuperacion-solicitud-actions";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);
const revalidatePathMock = vi.mocked(revalidatePath);

const NORMAL_CLAIMS = {
  sub: "user-1",
  amr: [{ method: "password" }],
  app_metadata: {},
};

function mockSupabase(
  options: {
    claims?: unknown;
    claimsData?: { data: { claims: unknown } | null; error: unknown } | null;
    claimsError?: unknown;
    rpcError?: { message?: string } | null;
  } = {},
) {
  const getClaims = vi.fn().mockResolvedValue(
    options.claimsError
      ? { data: null, error: options.claimsError }
      : options.claimsData !== undefined
        ? options.claimsData
        : {
            data: {
              claims: options.claims !== undefined ? options.claims : NORMAL_CLAIMS,
            },
            error: null,
          },
  );
  const rpc = vi.fn().mockResolvedValue({ error: options.rpcError ?? null });

  createClientMock.mockResolvedValue({ auth: { getClaims }, rpc } as never);
  return { getClaims, rpc };
}

describe("recuperarSolicitudExpiradaAction", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    revalidatePathMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it.each([
    ["sin sesión", { claimsData: { data: null, error: null } }],
    ["con error de autenticación", { claimsError: { message: "sesión inválida" } }],
    [
      "con sesión de recuperación",
      { claims: { sub: "user-1", amr: [{ method: "recovery" }], app_metadata: {} } },
    ],
    [
      "con AMR inválida",
      { claims: { sub: "user-1", amr: [], app_metadata: {} } },
    ],
    [
      "con claims sin usuario",
      { claims: { sub: "", amr: [{ method: "password" }], app_metadata: {} } },
    ],
  ])("rechaza la recuperación %s sin llamar a la RPC", async (_caso, options) => {
    const { rpc } = mockSupabase(options);

    const result = await recuperarSolicitudExpiradaAction();

    expect(result).toEqual({
      ok: false,
      message: "No autorizado. Iniciá sesión nuevamente.",
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("recupera la solicitud expirada del usuario autenticado y revalida la vista", async () => {
    const { rpc } = mockSupabase();

    const result = await recuperarSolicitudExpiradaAction();

    expect(result).toEqual({
      ok: true,
      message: "Solicitud recuperada. Quedó nuevamente pendiente de revisión.",
    });
    expect(rpc).toHaveBeenCalledWith("recuperar_solicitud_expirada");
    expect(revalidatePathMock).toHaveBeenCalledWith("/solicitud-pendiente");
  });

  it.each([
    ["No autorizado", "No autorizado. Iniciá sesión nuevamente."],
    [
      "El correo electrónico todavía no está confirmado",
      "Tenés que confirmar tu correo electrónico antes de recuperar la solicitud.",
    ],
    [
      "El DNI ya no está disponible para recuperar la solicitud",
      "El DNI ya no está disponible; no se puede recuperar la solicitud automáticamente. Comunicate con la administración del club.",
    ],
    [
      "Solicitud no encontrada o no recuperable",
      "La solicitud ya no se puede recuperar automáticamente. Si creés que es un error, comunicate con la administración del club.",
    ],
    [
      "Solicitud no encontrada",
      "La solicitud ya no se puede recuperar automáticamente. Si creés que es un error, comunicate con la administración del club.",
    ],
  ])("traduce el error de la RPC %j a un mensaje seguro", async (rpcMessage, expected) => {
    mockSupabase({ rpcError: { message: rpcMessage } });

    const result = await recuperarSolicitudExpiradaAction();

    expect(result).toEqual({ ok: false, message: expected });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("devuelve un error seguro y registra ante un fallo desconocido de la RPC", async () => {
    mockSupabase({ rpcError: { message: "deadlock detected" } });

    const result = await recuperarSolicitudExpiradaAction();

    expect(result).toEqual({
      ok: false,
      message: "No pudimos recuperar la solicitud. Intentá nuevamente en unos minutos.",
    });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error al recuperar una solicitud expirada.",
      { message: "deadlock detected" },
    );
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });
});
