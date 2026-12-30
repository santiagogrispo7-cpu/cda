import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearClienteSupabaseAdmin } from "@/lib/supabase/admin";
import {
  invalidarSesionRecuperacionServidor,
  registrarSesionRecuperacionServidor,
} from "./server";

vi.mock("@/lib/supabase/admin", () => ({
  crearClienteSupabaseAdmin: vi.fn(),
}));

const crearClienteSupabaseAdminMock = vi.mocked(crearClienteSupabaseAdmin);

const USER_ID = "11111111-1111-4111-8111-111111111111";
const SESSION_ID = "22222222-2222-4222-8222-222222222222";

function mockAdmin(rpc: ReturnType<typeof vi.fn>) {
  crearClienteSupabaseAdminMock.mockReturnValue({ rpc } as never);
  return rpc;
}

describe("registrarSesionRecuperacionServidor", () => {
  beforeEach(() => {
    crearClienteSupabaseAdminMock.mockReset();
  });

  it("registra la sesión exacta mediante la RPC de servicio", async () => {
    const rpc = mockAdmin(
      vi.fn().mockResolvedValue({
        data: "2026-12-28T17:30:00.000Z",
        error: null,
      }),
    );

    const result = await registrarSesionRecuperacionServidor({
      userId: USER_ID,
      sessionId: SESSION_ID,
    });

    expect(result).toEqual({
      ok: true,
      data: { expiraEn: "2026-12-28T17:30:00.000Z" },
    });
    expect(rpc).toHaveBeenCalledWith("recuperacion_registrar_sesion", {
      p_user_id: USER_ID,
      p_session_id: SESSION_ID,
    });
  });

  it.each([
    ["userId inválido", { userId: "no-es-uuid", sessionId: SESSION_ID }],
    ["sessionId inválido", { userId: USER_ID, sessionId: "no-es-uuid" }],
    ["userId vacío", { userId: "", sessionId: SESSION_ID }],
  ])("rechaza la entrada con %s sin crear cliente administrativo", async (_caso, input) => {
    const result = await registrarSesionRecuperacionServidor(input);

    expect(result).toEqual({ ok: false, error: { tipo: "validacion" } });
    expect(crearClienteSupabaseAdminMock).not.toHaveBeenCalled();
  });

  it("falla de forma segura si no hay cliente administrativo configurado", async () => {
    crearClienteSupabaseAdminMock.mockReturnValue(null);

    const result = await registrarSesionRecuperacionServidor({
      userId: USER_ID,
      sessionId: SESSION_ID,
    });

    expect(result).toEqual({ ok: false, error: { tipo: "configuracion" } });
  });

  it("normaliza el error de la RPC sin exponer detalles internos", async () => {
    mockAdmin(
      vi.fn().mockResolvedValue({
        data: null,
        error: {
          code: "P0002",
          message: "Sesión no encontrada con token-secreto",
        },
      }),
    );

    const result = await registrarSesionRecuperacionServidor({
      userId: USER_ID,
      sessionId: SESSION_ID,
    });

    expect(result).toEqual({
      ok: false,
      error: { tipo: "db", codigo: "P0002" },
    });
    expect(JSON.stringify(result)).not.toContain("token-secreto");
  });

  it("normaliza un error de RPC no estructurado", async () => {
    mockAdmin(vi.fn().mockResolvedValue({ data: null, error: "fallo" }));

    await expect(
      registrarSesionRecuperacionServidor({
        userId: USER_ID,
        sessionId: SESSION_ID,
      }),
    ).resolves.toEqual({ ok: false, error: { tipo: "db" } });
  });

  it.each([
    ["nulo", null],
    ["vacío", ""],
    ["numérico", 123],
    ["fecha inválida", "texto-invalido"],
  ])("rechaza una expiración %s de la RPC", async (_caso, data) => {
    mockAdmin(vi.fn().mockResolvedValue({ data, error: null }));

    await expect(
      registrarSesionRecuperacionServidor({
        userId: USER_ID,
        sessionId: SESSION_ID,
      }),
    ).resolves.toEqual({
      ok: false,
      error: { tipo: "respuesta_invalida" },
    });
  });

  it("convierte una excepción de la RPC en error de base controlado", async () => {
    mockAdmin(vi.fn().mockRejectedValue(new Error("fallo con token-secreto")));

    const result = await registrarSesionRecuperacionServidor({
      userId: USER_ID,
      sessionId: SESSION_ID,
    });

    expect(result).toEqual({ ok: false, error: { tipo: "db" } });
    expect(JSON.stringify(result)).not.toContain("token-secreto");
  });
});

describe("invalidarSesionRecuperacionServidor", () => {
  beforeEach(() => {
    crearClienteSupabaseAdminMock.mockReset();
  });

  it.each([true, false])(
    "invalida la sesión exacta mediante la RPC de servicio y devuelve %s",
    async (encontrada) => {
      const rpc = mockAdmin(
        vi.fn().mockResolvedValue({ data: encontrada, error: null }),
      );

      const result = await invalidarSesionRecuperacionServidor({
        userId: USER_ID,
        sessionId: SESSION_ID,
      });

      expect(result).toEqual({ ok: true, data: encontrada });
      expect(rpc).toHaveBeenCalledWith("recuperacion_invalidar_sesion", {
        p_user_id: USER_ID,
        p_session_id: SESSION_ID,
      });
    },
  );

  it.each([
    ["userId inválido", { userId: "no-es-uuid", sessionId: SESSION_ID }],
    ["sessionId inválido", { userId: USER_ID, sessionId: "no-es-uuid" }],
  ])("rechaza la entrada con %s sin crear cliente administrativo", async (_caso, input) => {
    const result = await invalidarSesionRecuperacionServidor(input);

    expect(result).toEqual({ ok: false, error: { tipo: "validacion" } });
    expect(crearClienteSupabaseAdminMock).not.toHaveBeenCalled();
  });

  it("falla de forma segura si no hay cliente administrativo configurado", async () => {
    crearClienteSupabaseAdminMock.mockReturnValue(null);

    await expect(
      invalidarSesionRecuperacionServidor({
        userId: USER_ID,
        sessionId: SESSION_ID,
      }),
    ).resolves.toEqual({ ok: false, error: { tipo: "configuracion" } });
  });

  it("normaliza el error de la RPC sin exponer mensajes internos", async () => {
    mockAdmin(
      vi.fn().mockResolvedValue({
        data: null,
        error: { code: "42501", message: "permiso denegado token-secreto" },
      }),
    );

    const result = await invalidarSesionRecuperacionServidor({
      userId: USER_ID,
      sessionId: SESSION_ID,
    });

    expect(result).toEqual({
      ok: false,
      error: { tipo: "db", codigo: "42501" },
    });
    expect(JSON.stringify(result)).not.toContain("token-secreto");
  });

  it.each([
    ["nulo", null],
    ["texto", "true"],
    ["numérico", 1],
    ["objeto", {}],
  ])("rechaza una respuesta %s de la RPC", async (_caso, data) => {
    mockAdmin(vi.fn().mockResolvedValue({ data, error: null }));

    await expect(
      invalidarSesionRecuperacionServidor({
        userId: USER_ID,
        sessionId: SESSION_ID,
      }),
    ).resolves.toEqual({
      ok: false,
      error: { tipo: "respuesta_invalida" },
    });
  });

  it("convierte una excepción de la RPC en error de base controlado", async () => {
    mockAdmin(vi.fn().mockRejectedValue(new Error("fallo con token-secreto")));

    await expect(
      invalidarSesionRecuperacionServidor({
        userId: USER_ID,
        sessionId: SESSION_ID,
      }),
    ).resolves.toEqual({ ok: false, error: { tipo: "db" } });
  });
});
