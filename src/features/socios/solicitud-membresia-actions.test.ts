import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { solicitarMembresia } from "./solicitud-membresia-actions";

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
  email: "ana@club.org",
  amr: [{ method: "password" }],
  app_metadata: {},
};

const validInput = {
  dni: "30.123.456",
  nombre: "  Ana María ",
  apellido: "O'Connor",
  fechaNacimiento: "1990-05-10",
  telefono: "+54 (11) 2345-6789",
};

type MockOptions = {
  claims?: unknown;
  claimsData?: { data: { claims: unknown } | null; error: unknown } | null;
  claimsError?: unknown;
  rpcError?: { message?: string; code?: string } | null;
};

function mockSupabase(options: MockOptions = {}) {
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
  const rpc = vi.fn().mockResolvedValue({
    data: options.rpcError ? null : "socio-nuevo-id",
    error: options.rpcError ?? null,
  });

  createClientMock.mockResolvedValue({ auth: { getClaims }, rpc } as never);
  return { getClaims, rpc };
}

describe("solicitarMembresia", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    revalidatePathMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("rechaza datos inválidos en el servidor sin llamar a Supabase", async () => {
    const result = await solicitarMembresia({ ...validInput, dni: "123" });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toBe("Revisá los datos ingresados.");
      expect(result.fieldErrors?.dni).toBe("Ingresá un DNI válido (7 u 8 dígitos).");
    }
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it.each<[string, MockOptions]>([
    ["sin sesión", { claimsData: { data: null, error: null } }],
    ["con error de autenticación", { claimsError: { message: "sesión inválida" } }],
    [
      "con sesión de recuperación",
      { claims: { sub: "user-1", amr: [{ method: "recovery" }], app_metadata: {} } },
    ],
    ["con AMR inválida", { claims: { sub: "user-1", amr: [], app_metadata: {} } }],
  ])("rechaza la solicitud %s sin llamar a la RPC", async (_caso, options) => {
    const { rpc } = mockSupabase(options);

    const result = await solicitarMembresia(validInput);

    expect(result).toEqual({
      ok: false,
      message: "No autorizado. Iniciá sesión nuevamente.",
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("envía la solicitud normalizada mediante la RPC y revalida el espacio personal", async () => {
    const { getClaims, rpc } = mockSupabase();

    const result = await solicitarMembresia(validInput);

    expect(result).toEqual({
      ok: true,
      message: "Tu solicitud de membresía fue enviada. Quedó pendiente de revisión.",
    });
    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("solicitar_asociacion", {
      p_dni: "30123456",
      p_nombre: "Ana María",
      p_apellido: "O'Connor",
      p_fecha_nacimiento: "1990-05-10",
      p_telefono: "+54 (11) 2345-6789",
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/inicio");
    expect(revalidatePathMock).toHaveBeenCalledWith("/solicitud");
  });

  it("mapea el DNI duplicado a un error del campo DNI", async () => {
    mockSupabase({
      rpcError: {
        code: "23505",
        message: "El DNI ya está registrado en una solicitud o socio activo",
      },
    });

    const result = await solicitarMembresia(validInput);

    expect(result).toEqual({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { dni: "El DNI ya está registrado en una solicitud o socio activo." },
    });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("informa si la cuenta ya tiene una solicitud registrada", async () => {
    mockSupabase({
      rpcError: { code: "P0001", message: "Ya tenés una solicitud de socio registrada" },
    });

    const result = await solicitarMembresia(validInput);

    expect(result).toEqual({
      ok: false,
      message:
        "Ya tenés una solicitud de socio registrada. Podés ver su estado en tu espacio personal.",
    });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("informa si el correo todavía no está confirmado", async () => {
    mockSupabase({
      rpcError: {
        code: "P0001",
        message: "Tenés que confirmar tu correo electrónico antes de solicitar la membresía",
      },
    });

    const result = await solicitarMembresia(validInput);

    expect(result).toEqual({
      ok: false,
      message: "Tenés que confirmar tu correo electrónico antes de solicitar la membresía.",
    });
  });

  it.each([
    ["Ingresá un DNI válido (7 u 8 dígitos).", "dni"],
    ["Ingresá tu nombre.", "nombre"],
    ["El apellido es demasiado largo.", "apellido"],
    ["Ingresá una fecha de nacimiento válida.", "fechaNacimiento"],
    ["Ingresá un teléfono válido.", "telefono"],
  ] as const)(
    "mapea el error de validación de la RPC %j al campo %s",
    async (rpcMessage, field) => {
      mockSupabase({ rpcError: { code: "22023", message: rpcMessage } });

      const result = await solicitarMembresia(validInput);

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.fieldErrors?.[field]).toBe(rpcMessage);
      }
    },
  );

  it("traduce No autorizado de la RPC a un mensaje de sesión", async () => {
    mockSupabase({ rpcError: { code: "42501", message: "No autorizado" } });

    const result = await solicitarMembresia(validInput);

    expect(result).toEqual({
      ok: false,
      message: "No autorizado. Iniciá sesión nuevamente.",
    });
  });

  it("traduce la falta de correo de la cuenta", async () => {
    mockSupabase({
      rpcError: {
        code: "P0001",
        message: "Tu cuenta no tiene un correo electrónico disponible",
      },
    });

    const result = await solicitarMembresia(validInput);

    expect(result).toEqual({
      ok: false,
      message: "Tu cuenta no tiene un correo electrónico disponible.",
    });
  });

  it("devuelve un error seguro ante un fallo desconocido sin filtrar datos personales", async () => {
    mockSupabase({
      rpcError: {
        code: "XX000",
        message: "Error interno con 30123456 y Ana María",
      },
    });

    const result = await solicitarMembresia(validInput);

    expect(result).toEqual({
      ok: false,
      message: "No pudimos enviar tu solicitud. Intentá nuevamente en unos minutos.",
    });
    expect(revalidatePathMock).not.toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalledWith("Error al solicitar la membresía.", {
      code: "XX000",
    });
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("30123456");
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("Ana María");
  });
});
