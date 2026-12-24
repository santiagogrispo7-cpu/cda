import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BackendRecuperacionAdmin } from "./backend";
import type { ProveedorCorreoRecuperacionAdmin } from "./email-provider";
import {
  MENSAJE_CONTRASENA_ADMIN_ACTUALIZADA,
  MENSAJE_CONTRASENA_DEBIL_ADMIN,
  MENSAJE_CONTRASENA_REPETIDA_ADMIN,
  MENSAJE_ENLACE_ADMIN_INVALIDO,
  MENSAJE_ERROR_RECUPERACION_ADMIN,
  MENSAJE_ERROR_RESTABLECER_ADMIN,
  MENSAJE_RATE_LIMIT_ADMIN,
  MENSAJE_RECUPERACION_ADMIN_ENVIADA,
} from "./messages";
import {
  consultarRecuperacionAdminServicio,
  restablecerContrasenaAdminServicio,
  solicitarRecuperacionAdminServicio,
} from "./service";
import { hashearTokenRecuperacionAdmin } from "./token";
import { TOKEN_RECUPERACION_ADMIN_PATTERN } from "./validation";

const TOKEN = "A".repeat(43);
const TOKEN_HASH = hashearTokenRecuperacionAdmin(TOKEN);
const PROCESO_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const EXPIRA = "2026-12-24T12:20:00.000Z";
const PASSWORD = "ClaveNueva1";
const EMAIL = "admin@club.org";
const ORIGEN = "https://club.example.org";

function crearBackend() {
  const solicitar = vi.fn().mockResolvedValue({
    ok: true,
    data: { resultado: "creado", proceso_id: PROCESO_ID, expira_en: EXPIRA },
  });
  const consultar = vi.fn().mockResolvedValue({
    ok: true,
    data: { resultado: "valido", expira_en: EXPIRA },
  });
  const consumir = vi.fn().mockResolvedValue({
    ok: true,
    data: {
      resultado: "consumido",
      proceso_id: PROCESO_ID,
      user_id: USER_ID,
      expira_en: EXPIRA,
    },
  });
  const fallar = vi.fn().mockResolvedValue({
    ok: true,
    data: { resultado: "fallida", fallida_en: EXPIRA },
  });
  const completar = vi.fn().mockResolvedValue({
    ok: true,
    data: { resultado: "completado", completada_en: EXPIRA },
  });
  const cancelar = vi.fn().mockResolvedValue({
    ok: true,
    data: { resultado: "cancelada", cancelada_en: EXPIRA },
  });
  const revocarSesiones = vi.fn().mockResolvedValue({ ok: true, data: 2 });
  const actualizarContrasena = vi.fn().mockResolvedValue({ ok: true, data: undefined });
  const esEmailAdministrativo = vi.fn().mockResolvedValue({ ok: true, data: false });

  const backend: BackendRecuperacionAdmin = {
    solicitar,
    consultar,
    consumir,
    fallar,
    completar,
    cancelar,
    revocarSesiones,
    actualizarContrasena,
    esEmailAdministrativo,
  };

  return {
    backend,
    mocks: {
      solicitar,
      consultar,
      consumir,
      fallar,
      completar,
      cancelar,
      revocarSesiones,
      actualizarContrasena,
      esEmailAdministrativo,
    },
  };
}

function crearProveedor() {
  const obtenerConfiguracion = vi.fn().mockReturnValue({ configurado: true });
  const enviarRecuperacionAdmin = vi
    .fn()
    .mockResolvedValue({ ok: true, idMensaje: "msg_1" });

  const proveedor: ProveedorCorreoRecuperacionAdmin = {
    obtenerConfiguracion,
    enviarRecuperacionAdmin,
  };

  return { proveedor, obtenerConfiguracion, enviarRecuperacionAdmin };
}

function extraerTokenDeEnlace(enlace: string): string {
  const url = new URL(enlace);
  expect(url.origin).toBe(ORIGEN);
  expect(url.pathname).toBe("/admin/restablecer-contrasena");
  const token = url.searchParams.get("token");
  expect(token).toMatch(TOKEN_RECUPERACION_ADMIN_PATTERN);
  return token ?? "";
}

function logsComoTexto(errorSpy: ReturnType<typeof vi.spyOn>, logSpy: ReturnType<typeof vi.spyOn>) {
  return JSON.stringify([...errorSpy.mock.calls, ...logSpy.mock.calls]);
}

describe("solicitarRecuperacionAdminServicio", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
    logSpy.mockRestore();
  });

  it("falla antes de crear el proceso o enviar correo si falta configuración del proveedor", async () => {
    const { backend, mocks } = crearBackend();
    const obtenerOrigenSitio = vi.fn().mockResolvedValue(ORIGEN);
    const { proveedor, enviarRecuperacionAdmin } = crearProveedor();
    vi.mocked(proveedor.obtenerConfiguracion).mockReturnValue({
      configurado: false,
      variablesFaltantes: ["RESEND_API_KEY", "RECUPERACION_ADMIN_EMAIL_FROM"],
    });

    const resultado = await solicitarRecuperacionAdminServicio(EMAIL, {
      backend,
      proveedorCorreo: proveedor,
      obtenerOrigenSitio,
    });

    expect(resultado).toEqual({ ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN });
    expect(mocks.solicitar).not.toHaveBeenCalled();
    expect(enviarRecuperacionAdmin).not.toHaveBeenCalled();
    expect(obtenerOrigenSitio).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("proveedor de correo"),
      { variablesFaltantes: ["RESEND_API_KEY", "RECUPERACION_ADMIN_EMAIL_FROM"] },
    );
    expect(logsComoTexto(errorSpy, logSpy)).not.toContain(EMAIL);
  });

  it("falla antes de crear el proceso si falta el cliente administrativo de Supabase", async () => {
    const { proveedor, enviarRecuperacionAdmin } = crearProveedor();
    const obtenerOrigenSitio = vi.fn().mockResolvedValue(ORIGEN);

    const resultado = await solicitarRecuperacionAdminServicio(EMAIL, {
      backend: null,
      proveedorCorreo: proveedor,
      obtenerOrigenSitio,
    });

    expect(resultado).toEqual({ ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN });
    expect(enviarRecuperacionAdmin).not.toHaveBeenCalled();
    expect(obtenerOrigenSitio).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("cliente administrativo de Supabase"),
    );
  });

  it.each([
    ["indefinido", undefined],
    ["vacío", "   "],
    ["protocolo no permitido", "ftp://club.example.org"],
    ["URL inválida", "no-es-una-url"],
    ["con credenciales", "https://usuario:clave@club.example.org"],
  ])("rechaza un origen de sitio inválido (%s) sin crear proceso ni enviar correo", async (_caso, origen) => {
    const { backend, mocks } = crearBackend();
    const { proveedor, enviarRecuperacionAdmin } = crearProveedor();

    const resultado = await solicitarRecuperacionAdminServicio(EMAIL, {
      backend,
      proveedorCorreo: proveedor,
      obtenerOrigenSitio: vi.fn().mockResolvedValue(origen),
    });

    expect(resultado).toEqual({ ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN });
    expect(mocks.solicitar).not.toHaveBeenCalled();
    expect(enviarRecuperacionAdmin).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("origen válido"),
    );
    if (origen) {
      expect(logsComoTexto(errorSpy, logSpy)).not.toContain(origen);
    }
  });

  it("falla de forma segura si obtenerOrigenSitio lanza una excepción", async () => {
    const { backend, mocks } = crearBackend();
    const { proveedor } = crearProveedor();

    const resultado = await solicitarRecuperacionAdminServicio(EMAIL, {
      backend,
      proveedorCorreo: proveedor,
      obtenerOrigenSitio: vi.fn().mockRejectedValue(new Error("secreto de origen")),
    });

    expect(resultado).toEqual({ ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN });
    expect(mocks.solicitar).not.toHaveBeenCalled();
    expect(logsComoTexto(errorSpy, logSpy)).not.toContain("secreto de origen");
  });

  it("crea el proceso, envía el enlace con token aleatorio y devuelve un mensaje genérico", async () => {
    const { backend, mocks } = crearBackend();
    const { proveedor, enviarRecuperacionAdmin } = crearProveedor();
    const obtenerOrigenSitio = vi.fn().mockResolvedValue(`${ORIGEN}/login?x=1`);

    const resultado = await solicitarRecuperacionAdminServicio(`  ${EMAIL}  `, {
      backend,
      proveedorCorreo: proveedor,
      obtenerOrigenSitio,
    });

    expect(resultado).toEqual({ ok: true, message: MENSAJE_RECUPERACION_ADMIN_ENVIADA });
    expect(mocks.solicitar).toHaveBeenCalledTimes(1);
    const solicitud = mocks.solicitar.mock.calls[0][0] as {
      email: string;
      tokenHash: string;
    };
    expect(solicitud.email).toBe(EMAIL);
    expect(solicitud.tokenHash).toMatch(/^[0-9a-f]{64}$/);

    expect(enviarRecuperacionAdmin).toHaveBeenCalledTimes(1);
    const mensaje = enviarRecuperacionAdmin.mock.calls[0][0] as {
      destinatario: string;
      enlace: string;
    };
    expect(mensaje.destinatario).toBe(EMAIL);
    const token = extraerTokenDeEnlace(mensaje.enlace);
    expect(token).toHaveLength(43);
    expect(solicitud.tokenHash).toBe(hashearTokenRecuperacionAdmin(token));
    expect(solicitud.tokenHash).not.toContain(token);

    const logs = logsComoTexto(errorSpy, logSpy);
    expect(logs).not.toContain(token);
    expect(logs).not.toContain(solicitud.tokenHash);
    expect(logs).not.toContain(EMAIL);
  });

  it("devuelve el mismo mensaje genérico y no envía correo si el correo no es de un admin", async () => {
    const { backend, mocks } = crearBackend();
    mocks.solicitar.mockResolvedValue({ ok: true, data: { resultado: "no_encontrado" } });
    const { proveedor, enviarRecuperacionAdmin } = crearProveedor();

    const resultado = await solicitarRecuperacionAdminServicio(EMAIL, {
      backend,
      proveedorCorreo: proveedor,
      obtenerOrigenSitio: vi.fn().mockResolvedValue(ORIGEN),
    });

    expect(resultado).toEqual({ ok: true, message: MENSAJE_RECUPERACION_ADMIN_ENVIADA });
    expect(mocks.solicitar).toHaveBeenCalledWith({
      email: EMAIL,
      tokenHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(enviarRecuperacionAdmin).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("devuelve el mismo mensaje genérico si el backend devuelve en_proceso y no envía correo", async () => {
    const { backend, mocks } = crearBackend();
    mocks.solicitar.mockResolvedValue({ ok: true, data: { resultado: "en_proceso" } });
    const { proveedor, enviarRecuperacionAdmin } = crearProveedor();

    const resultado = await solicitarRecuperacionAdminServicio(EMAIL, {
      backend,
      proveedorCorreo: proveedor,
      obtenerOrigenSitio: vi.fn().mockResolvedValue(ORIGEN),
    });

    expect(resultado).toEqual({ ok: true, message: MENSAJE_RECUPERACION_ADMIN_ENVIADA });
    expect(mocks.solicitar).toHaveBeenCalledTimes(1);
    expect(enviarRecuperacionAdmin).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("devuelve error seguro si el backend falla al solicitar y no registra secretos", async () => {
    const { backend, mocks } = crearBackend();
    mocks.solicitar.mockResolvedValue({
      ok: false,
      error: { tipo: "db", codigo: "42501" },
    });
    const { proveedor, enviarRecuperacionAdmin } = crearProveedor();

    const resultado = await solicitarRecuperacionAdminServicio(EMAIL, {
      backend,
      proveedorCorreo: proveedor,
      obtenerOrigenSitio: vi.fn().mockResolvedValue(ORIGEN),
    });

    expect(resultado).toEqual({ ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN });
    expect(enviarRecuperacionAdmin).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      "Error al solicitar la recuperación administrativa.",
      { tipo: "db", codigo: "42501", estado: undefined },
    );
    const logs = logsComoTexto(errorSpy, logSpy);
    expect(logs).not.toContain(EMAIL);
    const hash = (mocks.solicitar.mock.calls[0][0] as { tokenHash: string }).tokenHash;
    expect(logs).not.toContain(hash);
  });

  it("devuelve error seguro si el backend lanza una excepción al solicitar", async () => {
    const { backend, mocks } = crearBackend();
    mocks.solicitar.mockRejectedValue(new Error("detalle interno con token"));
    const { proveedor, enviarRecuperacionAdmin } = crearProveedor();

    const resultado = await solicitarRecuperacionAdminServicio(EMAIL, {
      backend,
      proveedorCorreo: proveedor,
      obtenerOrigenSitio: vi.fn().mockResolvedValue(ORIGEN),
    });

    expect(resultado).toEqual({ ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN });
    expect(enviarRecuperacionAdmin).not.toHaveBeenCalled();
    expect(logsComoTexto(errorSpy, logSpy)).not.toContain("detalle interno");
  });

  it.each([
    [
      "error de envío",
      { ok: false, motivo: "error_envio" },
      "No se pudo enviar el correo de recuperación administrativa.",
    ],
    [
      "proveedor no configurado al enviar",
      {
        ok: false,
        motivo: "no_configurado",
        variablesFaltantes: ["RESEND_API_KEY"],
      },
      "dejó de estar configurado",
    ],
  ])(
    "marca el proceso como fallido cuando el envío falla por %s y mantiene el bloqueo",
    async (_caso, respuestaEnvio, textoLog) => {
      const { backend, mocks } = crearBackend();
      const { proveedor, enviarRecuperacionAdmin } = crearProveedor();
      enviarRecuperacionAdmin.mockResolvedValue(respuestaEnvio);

      const resultado = await solicitarRecuperacionAdminServicio(EMAIL, {
        backend,
        proveedorCorreo: proveedor,
        obtenerOrigenSitio: vi.fn().mockResolvedValue(ORIGEN),
      });

      expect(resultado).toEqual({ ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN });
      expect(mocks.fallar).toHaveBeenCalledTimes(1);
      const [procesoId, motivo] = mocks.fallar.mock.calls[0] as [string, string];
      expect(procesoId).toBe(PROCESO_ID);
      expect(motivo.length).toBeGreaterThan(0);
      expect(motivo.length).toBeLessThanOrEqual(300);
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining(textoLog),
        expect.anything(),
      );
      const logs = logsComoTexto(errorSpy, logSpy);
      expect(logs).not.toContain(EMAIL);
      expect(logs).not.toContain("A".repeat(43));
    },
  );

  it("marca el proceso como fallido si el proveedor de correo lanza una excepción", async () => {
    const { backend, mocks } = crearBackend();
    const { proveedor, enviarRecuperacionAdmin } = crearProveedor();
    enviarRecuperacionAdmin.mockRejectedValue(new Error("fallo de red con token"));

    const resultado = await solicitarRecuperacionAdminServicio(EMAIL, {
      backend,
      proveedorCorreo: proveedor,
      obtenerOrigenSitio: vi.fn().mockResolvedValue(ORIGEN),
    });

    expect(resultado).toEqual({ ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN });
    expect(mocks.fallar).toHaveBeenCalledWith(
      PROCESO_ID,
      expect.stringContaining("No se pudo enviar el correo"),
    );
    expect(logsComoTexto(errorSpy, logSpy)).not.toContain("fallo de red con token");
  });

  it("no lanza ni devuelve éxito si fallar también falla al marcar el envío fallido", async () => {
    const { backend, mocks } = crearBackend();
    const { proveedor, enviarRecuperacionAdmin } = crearProveedor();
    enviarRecuperacionAdmin.mockResolvedValue({ ok: false, motivo: "error_envio" });
    mocks.fallar.mockResolvedValue({
      ok: false,
      error: { tipo: "db", codigo: "XX000" },
    });

    const resultado = await solicitarRecuperacionAdminServicio(EMAIL, {
      backend,
      proveedorCorreo: proveedor,
      obtenerOrigenSitio: vi.fn().mockResolvedValue(ORIGEN),
    });

    expect(resultado).toEqual({ ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN });
    expect(mocks.fallar).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("No se pudo marcar como fallido"),
      expect.objectContaining({ tipo: "db" }),
    );
  });
});

describe("consultarRecuperacionAdminServicio", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
    logSpy.mockRestore();
  });

  it.each([
    ["ausente", undefined],
    ["nulo", null],
    ["número", 123],
    ["corto", "A".repeat(42)],
    ["largo", "A".repeat(44)],
    ["caracteres inválidos", `${"A".repeat(42)}+`],
  ])("rechaza un token con formato inválido (%s) sin consultar el backend", async (_caso, token) => {
    const { backend, mocks } = crearBackend();

    const resultado = await consultarRecuperacionAdminServicio(token, { backend });

    expect(resultado).toEqual({ valido: false, motivo: "formato" });
    expect(mocks.consultar).not.toHaveBeenCalled();
  });

  it("devuelve no_disponible si falta el backend", async () => {
    const resultado = await consultarRecuperacionAdminServicio(TOKEN, { backend: null });

    expect(resultado).toEqual({ valido: false, motivo: "no_disponible" });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("falta el cliente administrativo de Supabase"),
    );
  });

  it("consulta por hash y devuelve válido con la expiración", async () => {
    const { backend, mocks } = crearBackend();

    const resultado = await consultarRecuperacionAdminServicio(TOKEN, { backend });

    expect(resultado).toEqual({ valido: true, expiraEn: EXPIRA });
    expect(mocks.consultar).toHaveBeenCalledWith(TOKEN_HASH);
    expect(mocks.consultar).not.toHaveBeenCalledWith(TOKEN);
  });

  it.each([
    ["usado", "usado"],
    ["expirado", "expirado"],
    ["invalido", "invalido"],
  ] as const)("mapea el resultado %s del backend a motivo %s", async (resultadoBackend, motivo) => {
    const { backend, mocks } = crearBackend();
    mocks.consultar.mockResolvedValue({ ok: true, data: { resultado: resultadoBackend } });

    const resultado = await consultarRecuperacionAdminServicio(TOKEN, { backend });

    expect(resultado).toEqual({ valido: false, motivo });
  });

  it("trata como inválido un token alterado que el backend no encuentra", async () => {
    const { backend, mocks } = crearBackend();
    const tokenAlterado = `${"A".repeat(42)}B`;
    mocks.consultar.mockResolvedValue({ ok: true, data: { resultado: "invalido" } });

    const resultado = await consultarRecuperacionAdminServicio(tokenAlterado, { backend });

    expect(resultado).toEqual({ valido: false, motivo: "invalido" });
    expect(mocks.consultar).toHaveBeenCalledWith(hashearTokenRecuperacionAdmin(tokenAlterado));
  });

  it("devuelve no_disponible ante error o excepción del backend sin registrar secretos", async () => {
    const { backend, mocks } = crearBackend();
    mocks.consultar.mockResolvedValueOnce({
      ok: false,
      error: { tipo: "db", codigo: "42501" },
    });
    mocks.consultar.mockRejectedValueOnce(new Error(`excepción con ${TOKEN}`));

    await expect(
      consultarRecuperacionAdminServicio(TOKEN, { backend }),
    ).resolves.toEqual({ valido: false, motivo: "no_disponible" });
    await expect(
      consultarRecuperacionAdminServicio(TOKEN, { backend }),
    ).resolves.toEqual({ valido: false, motivo: "no_disponible" });

    expect(errorSpy).toHaveBeenCalledWith(
      "Error al consultar el enlace de recuperación administrativa.",
      { tipo: "db", codigo: "42501", estado: undefined },
    );
    const logs = logsComoTexto(errorSpy, logSpy);
    expect(logs).not.toContain(TOKEN);
    expect(logs).not.toContain(TOKEN_HASH);
  });
});

describe("restablecerContrasenaAdminServicio", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
    logSpy.mockRestore();
  });

  it.each([
    ["formato inválido", "corto"],
    ["token alterado con caracteres inválidos", `${"A".repeat(42)}+`],
  ])("rechaza un token con %s sin consumir ni actualizar", async (_caso, token) => {
    const { backend, mocks } = crearBackend();

    const resultado = await restablecerContrasenaAdminServicio(
      { token, password: PASSWORD },
      { backend },
    );

    expect(resultado).toEqual({ ok: false, message: MENSAJE_ENLACE_ADMIN_INVALIDO });
    expect(mocks.consumir).not.toHaveBeenCalled();
    expect(mocks.actualizarContrasena).not.toHaveBeenCalled();
  });

  it("devuelve error seguro si falta el backend", async () => {
    const resultado = await restablecerContrasenaAdminServicio(
      { token: TOKEN, password: PASSWORD },
      { backend: null },
    );

    expect(resultado).toEqual({ ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("falta el cliente administrativo de Supabase"),
    );
  });

  it.each([
    "invalido",
    "expirado",
    "usado",
    "no_autorizado",
  ] as const)(
    "rechaza el restablecimiento cuando consumir devuelve %s sin tocar la contraseña ni las sesiones",
    async (resultadoConsumo) => {
      const { backend, mocks } = crearBackend();
      mocks.consumir.mockResolvedValue({ ok: true, data: { resultado: resultadoConsumo } });

      const resultado = await restablecerContrasenaAdminServicio(
        { token: TOKEN, password: PASSWORD },
        { backend },
      );

      expect(resultado).toEqual({ ok: false, message: MENSAJE_ENLACE_ADMIN_INVALIDO });
      expect(mocks.consumir).toHaveBeenCalledWith(TOKEN_HASH);
      expect(mocks.actualizarContrasena).not.toHaveBeenCalled();
      expect(mocks.revocarSesiones).not.toHaveBeenCalled();
      expect(mocks.completar).not.toHaveBeenCalled();
      expect(mocks.fallar).not.toHaveBeenCalled();
      if (resultadoConsumo === "no_autorizado") {
        expect(errorSpy).toHaveBeenCalledWith(
          expect.stringContaining("ya no tiene autorización administrativa"),
        );
      }
    },
  );

  it("devuelve error seguro si consumir falla o lanza una excepción", async () => {
    const { backend, mocks } = crearBackend();
    mocks.consumir.mockResolvedValueOnce({
      ok: false,
      error: { tipo: "db", codigo: "42501" },
    });
    mocks.consumir.mockRejectedValueOnce(new Error(`excepción con ${TOKEN}`));

    await expect(
      restablecerContrasenaAdminServicio({ token: TOKEN, password: PASSWORD }, { backend }),
    ).resolves.toEqual({ ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN });
    await expect(
      restablecerContrasenaAdminServicio({ token: TOKEN, password: PASSWORD }, { backend }),
    ).resolves.toEqual({ ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN });

    expect(mocks.actualizarContrasena).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      "Error al consumir el token de recuperación administrativa.",
      { tipo: "db", codigo: "42501", estado: undefined },
    );
    const logs = logsComoTexto(errorSpy, logSpy);
    expect(logs).not.toContain(TOKEN);
    expect(logs).not.toContain(PASSWORD);
  });

  it("consume, actualiza la contraseña del usuario de la fila, revoca sesiones y completa en orden", async () => {
    const { backend, mocks } = crearBackend();
    const orden: string[] = [];
    mocks.consumir.mockImplementation(async () => {
      orden.push("consumir");
      return {
        ok: true,
        data: {
          resultado: "consumido",
          proceso_id: PROCESO_ID,
          user_id: USER_ID,
          expira_en: EXPIRA,
        },
      };
    });
    mocks.actualizarContrasena.mockImplementation(async () => {
      orden.push("actualizarContrasena");
      return { ok: true, data: undefined };
    });
    mocks.revocarSesiones.mockImplementation(async () => {
      orden.push("revocarSesiones");
      return { ok: true, data: 2 };
    });
    mocks.completar.mockImplementation(async () => {
      orden.push("completar");
      return { ok: true, data: { resultado: "completado", completada_en: EXPIRA } };
    });

    const resultado = await restablecerContrasenaAdminServicio(
      { token: TOKEN, password: PASSWORD },
      { backend },
    );

    expect(resultado).toEqual({
      ok: true,
      message: MENSAJE_CONTRASENA_ADMIN_ACTUALIZADA,
      redirectTo: "/admin/login?contrasena-actualizada=1",
    });
    expect(mocks.consumir).toHaveBeenCalledWith(TOKEN_HASH);
    expect(mocks.actualizarContrasena).toHaveBeenCalledWith(USER_ID, PASSWORD);
    expect(mocks.revocarSesiones).toHaveBeenCalledWith(USER_ID);
    expect(mocks.completar).toHaveBeenCalledWith(PROCESO_ID);
    expect(mocks.fallar).not.toHaveBeenCalled();
    expect(orden).toEqual([
      "consumir",
      "actualizarContrasena",
      "revocarSesiones",
      "completar",
    ]);

    const logs = logsComoTexto(errorSpy, logSpy);
    expect(logs).not.toContain(TOKEN);
    expect(logs).not.toContain(PASSWORD);
    expect(logs).not.toContain(TOKEN_HASH);
  });

  it.each([
    [
      "contraseña repetida",
      { ok: false, error: { tipo: "auth", codigo: "same_password", estado: 400 } },
      MENSAJE_CONTRASENA_REPETIDA_ADMIN,
    ],
    [
      "contraseña débil",
      { ok: false, error: { tipo: "auth", codigo: "weak_password", estado: 400 } },
      MENSAJE_CONTRASENA_DEBIL_ADMIN,
    ],
    [
      "demasiados intentos",
      { ok: false, error: { tipo: "auth", codigo: "over_request_rate_limit", estado: 429 } },
      MENSAJE_RATE_LIMIT_ADMIN,
    ],
    [
      "error de autenticación genérico",
      { ok: false, error: { tipo: "auth", codigo: "unexpected_failure", estado: 500 } },
      MENSAJE_ERROR_RESTABLECER_ADMIN,
    ],
    [
      "error de base de datos",
      { ok: false, error: { tipo: "db", codigo: "XX000" } },
      MENSAJE_ERROR_RESTABLECER_ADMIN,
    ],
  ])(
    "si actualizar la contraseña falla por %s, marca el proceso como fallido y no revoca ni completa",
    async (_caso, respuestaActualizacion, mensajeEsperado) => {
      const { backend, mocks } = crearBackend();
      mocks.actualizarContrasena.mockResolvedValue(respuestaActualizacion);

      const resultado = await restablecerContrasenaAdminServicio(
        { token: TOKEN, password: PASSWORD },
        { backend },
      );

      expect(resultado).toEqual({ ok: false, message: mensajeEsperado });
      expect(mocks.fallar).toHaveBeenCalledTimes(1);
      const [procesoId, motivo] = mocks.fallar.mock.calls[0] as [string, string];
      expect(procesoId).toBe(PROCESO_ID);
      expect(motivo.length).toBeGreaterThan(0);
      expect(motivo.length).toBeLessThanOrEqual(300);
      expect(mocks.revocarSesiones).not.toHaveBeenCalled();
      expect(mocks.completar).not.toHaveBeenCalled();
      const logs = logsComoTexto(errorSpy, logSpy);
      expect(logs).not.toContain(TOKEN);
      expect(logs).not.toContain(PASSWORD);
    },
  );

  it("si actualizar la contraseña lanza una excepción, marca el proceso como fallido y mantiene el bloqueo", async () => {
    const { backend, mocks } = crearBackend();
    mocks.actualizarContrasena.mockRejectedValue(new Error(`fallo con ${PASSWORD}`));

    const resultado = await restablecerContrasenaAdminServicio(
      { token: TOKEN, password: PASSWORD },
      { backend },
    );

    expect(resultado).toEqual({ ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN });
    expect(mocks.fallar).toHaveBeenCalledWith(
      PROCESO_ID,
      expect.stringContaining("No se pudo actualizar la contraseña"),
    );
    expect(mocks.revocarSesiones).not.toHaveBeenCalled();
    expect(mocks.completar).not.toHaveBeenCalled();
    const logs = logsComoTexto(errorSpy, logSpy);
    expect(logs).not.toContain(PASSWORD);
    expect(logs).not.toContain("fallo con");
  });

  it("si marcar como fallido también falla, devuelve igualmente el error seguro sin completar", async () => {
    const { backend, mocks } = crearBackend();
    mocks.actualizarContrasena.mockResolvedValue({
      ok: false,
      error: { tipo: "auth", codigo: "weak_password", estado: 400 },
    });
    mocks.fallar.mockRejectedValue(new Error("fallo al persistir fallo"));

    const resultado = await restablecerContrasenaAdminServicio(
      { token: TOKEN, password: PASSWORD },
      { backend },
    );

    expect(resultado).toEqual({ ok: false, message: MENSAJE_CONTRASENA_DEBIL_ADMIN });
    expect(mocks.fallar).toHaveBeenCalledTimes(1);
    expect(mocks.revocarSesiones).not.toHaveBeenCalled();
    expect(mocks.completar).not.toHaveBeenCalled();
    const logs = logsComoTexto(errorSpy, logSpy);
    expect(logs).not.toContain("fallo al persistir fallo");
  });

  it.each([
    [
      "respuesta de error",
      { ok: false, error: { tipo: "db", codigo: "XX000" } },
    ],
    [
      "excepción",
      new Error("fallo de revocación con secreto"),
    ],
  ])(
    "si revocar sesiones falla por %s, marca el proceso como fallido y no lo completa",
    async (_caso, respuestaRevocacion) => {
      const { backend, mocks } = crearBackend();
      if (respuestaRevocacion instanceof Error) {
        mocks.revocarSesiones.mockRejectedValue(respuestaRevocacion);
      } else {
        mocks.revocarSesiones.mockResolvedValue(respuestaRevocacion);
      }

      const resultado = await restablecerContrasenaAdminServicio(
        { token: TOKEN, password: PASSWORD },
        { backend },
      );

      expect(resultado).toEqual({ ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN });
      expect(mocks.actualizarContrasena).toHaveBeenCalledWith(USER_ID, PASSWORD);
      expect(mocks.fallar).toHaveBeenCalledWith(
        PROCESO_ID,
        expect.stringContaining("No se pudieron revocar las sesiones"),
      );
      expect(mocks.completar).not.toHaveBeenCalled();
      expect(logsComoTexto(errorSpy, logSpy)).not.toContain("secreto");
    },
  );

  it.each([
    [
      "respuesta de error",
      { ok: false, error: { tipo: "db", codigo: "XX000" } },
    ],
    [
      "resultado estado_invalido",
      { ok: true, data: { resultado: "estado_invalido" } },
    ],
    [
      "excepción",
      new Error("fallo al completar con secreto"),
    ],
  ])(
    "si completar falla por %s, marca el proceso como fallido y devuelve error seguro",
    async (_caso, respuestaCompletar) => {
      const { backend, mocks } = crearBackend();
      if (respuestaCompletar instanceof Error) {
        mocks.completar.mockRejectedValue(respuestaCompletar);
      } else {
        mocks.completar.mockResolvedValue(respuestaCompletar);
      }

      const resultado = await restablecerContrasenaAdminServicio(
        { token: TOKEN, password: PASSWORD },
        { backend },
      );

      expect(resultado).toEqual({ ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN });
      expect(mocks.fallar).toHaveBeenCalledWith(
        PROCESO_ID,
        expect.stringContaining("No se pudo completar el proceso"),
      );
      expect(mocks.revocarSesiones).toHaveBeenCalledWith(USER_ID);
      expect(logsComoTexto(errorSpy, logSpy)).not.toContain("secreto");
    },
  );

  it("no permite reutilizar el mismo token en un segundo intento", async () => {
    const { backend, mocks } = crearBackend();
    mocks.consumir
      .mockResolvedValueOnce({
        ok: true,
        data: {
          resultado: "consumido",
          proceso_id: PROCESO_ID,
          user_id: USER_ID,
          expira_en: EXPIRA,
        },
      })
      .mockResolvedValueOnce({ ok: true, data: { resultado: "usado" } });

    const primero = await restablecerContrasenaAdminServicio(
      { token: TOKEN, password: PASSWORD },
      { backend },
    );
    const segundo = await restablecerContrasenaAdminServicio(
      { token: TOKEN, password: "OtraClave2" },
      { backend },
    );

    expect(primero.ok).toBe(true);
    expect(segundo).toEqual({ ok: false, message: MENSAJE_ENLACE_ADMIN_INVALIDO });
    expect(mocks.actualizarContrasena).toHaveBeenCalledTimes(1);
    expect(mocks.revocarSesiones).toHaveBeenCalledTimes(1);
    expect(mocks.completar).toHaveBeenCalledTimes(1);
    expect(mocks.consumir).toHaveBeenCalledTimes(2);
  });
});
