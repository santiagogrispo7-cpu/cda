import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { obtenerAccesoAdministrativo } from "./admin-access";
import { getSesionVerificada, type SesionVerificada } from "./session-security";

vi.mock("./session-security", () => ({
  getSesionVerificada: vi.fn(),
}));

const getSesionVerificadaMock = vi.mocked(getSesionVerificada);

function sesionNormal(appMetadata: Record<string, unknown> = { role: "admin_general" }): SesionVerificada {
  return {
    estado: "normal",
    userId: "admin-1",
    claims: { sub: "admin-1" },
    appMetadata,
  };
}

describe("obtenerAccesoAdministrativo", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    getSesionVerificadaMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("permite el acceso con sesión normal, rol de personal y bloqueo en false", async () => {
    getSesionVerificadaMock.mockResolvedValue(sesionNormal({ role: "admin_socios" }));
    const consultarBloqueo = vi.fn().mockResolvedValue({ data: false, error: null });

    const resultado = await obtenerAccesoAdministrativo(
      {} as never,
      consultarBloqueo,
    );

    expect(resultado).toEqual({
      permitido: true,
      sesion: {
        estado: "normal",
        userId: "admin-1",
        claims: { sub: "admin-1" },
        appMetadata: { role: "admin_socios" },
      },
      rol: "admin_socios",
    });
    expect(consultarBloqueo).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it("acepta una consulta de bloqueo síncrona", async () => {
    getSesionVerificadaMock.mockResolvedValue(sesionNormal());

    const resultado = await obtenerAccesoAdministrativo({} as never, () => ({
      data: false,
      error: null,
    }));

    expect(resultado.permitido).toBe(true);
  });

  it("deniega con motivo bloqueado cuando la consulta devuelve true", async () => {
    getSesionVerificadaMock.mockResolvedValue(sesionNormal());

    const resultado = await obtenerAccesoAdministrativo({} as never, () =>
      Promise.resolve({ data: true, error: null }),
    );

    expect(resultado).toEqual({ permitido: false, motivo: "bloqueado" });
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it("aplica el filtro permitirRol antes de consultar el bloqueo", async () => {
    getSesionVerificadaMock.mockResolvedValue(sesionNormal({ role: "admin_contenido" }));
    const consultarBloqueo = vi.fn().mockResolvedValue({ data: false, error: null });

    const denegado = await obtenerAccesoAdministrativo({} as never, consultarBloqueo, {
      permitirRol: (rol) => rol !== "admin_contenido",
    });

    expect(denegado).toEqual({ permitido: false, motivo: "rol" });
    expect(consultarBloqueo).not.toHaveBeenCalled();

    const permitido = await obtenerAccesoAdministrativo({} as never, consultarBloqueo, {
      permitirRol: (rol) => rol === "admin_contenido",
    });

    expect(permitido.permitido).toBe(true);
    expect(consultarBloqueo).toHaveBeenCalledTimes(1);
  });

  it.each(["invalida", "sin_sesion", "recuperacion"] as const)(
    "deniega con motivo sesion para una sesión %s sin consultar el bloqueo",
    async (estado) => {
      getSesionVerificadaMock.mockResolvedValue(
        estado === "recuperacion"
          ? {
              estado,
              userId: "admin-1",
              claims: {},
              appMetadata: { role: "admin_general" },
            }
          : { estado },
      );
      const consultarBloqueo = vi.fn();

      const resultado = await obtenerAccesoAdministrativo({} as never, consultarBloqueo);

      expect(resultado).toEqual({ permitido: false, motivo: "sesion" });
      expect(consultarBloqueo).not.toHaveBeenCalled();
    },
  );

  it.each([
    {},
    { role: "socio" },
    { role: "admin" },
    { role: "contadora" },
    { role: "secretaria" },
    { role: "desconocido" },
    { role: null },
  ])(
    "deniega con motivo rol para app_metadata sin rol de personal válido (%j)",
    async (appMetadata) => {
      getSesionVerificadaMock.mockResolvedValue(sesionNormal(appMetadata));
      const consultarBloqueo = vi.fn();

      const resultado = await obtenerAccesoAdministrativo({} as never, consultarBloqueo);

      expect(resultado).toEqual({ permitido: false, motivo: "rol" });
      expect(consultarBloqueo).not.toHaveBeenCalled();
    },
  );

  it("deniega fail-closed y registra metadatos seguros si la consulta devuelve error", async () => {
    getSesionVerificadaMock.mockResolvedValue(sesionNormal());
    const error = {
      status: 503,
      code: "database_unavailable",
      message: "token secreto del administrador",
    };

    const resultado = await obtenerAccesoAdministrativo({} as never, () =>
      Promise.resolve({ data: null, error }),
    );

    expect(resultado).toEqual({ permitido: false, motivo: "error" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "No se pudo verificar el bloqueo administrativo.",
      { status: 503, code: "database_unavailable" },
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });

  it.each([null, undefined, "false", 0, 1, {}, []])(
    "deniega fail-closed si la consulta devuelve un valor no booleano (%j)",
    async (data) => {
      getSesionVerificadaMock.mockResolvedValue(sesionNormal());

      const resultado = await obtenerAccesoAdministrativo({} as never, () =>
        Promise.resolve({ data, error: null }),
      );

      expect(resultado).toEqual({ permitido: false, motivo: "error" });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "La verificación de bloqueo administrativo devolvió un valor inválido.",
      );
    },
  );

  it("deniega fail-closed si la consulta lanza una excepción sin filtrar secretos", async () => {
    getSesionVerificadaMock.mockResolvedValue(sesionNormal());
    const consultarBloqueo = vi
      .fn()
      .mockRejectedValue(new Error("fallo con token secreto"));

    const resultado = await obtenerAccesoAdministrativo({} as never, consultarBloqueo);

    expect(resultado).toEqual({ permitido: false, motivo: "error" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error inesperado al verificar el bloqueo administrativo.",
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });
});
