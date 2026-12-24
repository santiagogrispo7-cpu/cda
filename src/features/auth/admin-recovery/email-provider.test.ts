import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ProveedorCorreoResendAdmin,
  crearProveedorCorreoRecuperacionAdmin,
  type MensajeRecuperacionAdmin,
} from "./email-provider";

const MENSAJE: MensajeRecuperacionAdmin = {
  destinatario: "admin@club.org",
  enlace: "https://club.example.org/admin/restablecer-contrasena?token=abc123",
};

const ENV_CONFIGURADO = {
  RESEND_API_KEY: "re_test_key_secreta",
  RECUPERACION_ADMIN_EMAIL_FROM: "Club Deportivo Alsina <no-reply@club.example.org>",
} as unknown as NodeJS.ProcessEnv;

function respuestaJson(
  body: unknown,
  options: { ok?: boolean; status?: number } = {},
): Response {
  return {
    ok: options.ok ?? true,
    status: options.status ?? 200,
    json: vi.fn().mockResolvedValue(body),
  } as unknown as Response;
}

describe("ProveedorCorreoResendAdmin", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    consoleLogSpy.mockRestore();
  });

  it("informa configuración incompleta sin llamar a la red ni simular envíos", async () => {
    const fetchMock = vi.fn();
    const proveedor = new ProveedorCorreoResendAdmin(
      {} as NodeJS.ProcessEnv,
      fetchMock as unknown as typeof fetch,
    );

    expect(proveedor.obtenerConfiguracion()).toEqual({
      configurado: false,
      variablesFaltantes: ["RESEND_API_KEY", "RECUPERACION_ADMIN_EMAIL_FROM"],
    });

    const resultado = await proveedor.enviarRecuperacionAdmin(MENSAJE);

    expect(resultado).toEqual({
      ok: false,
      motivo: "no_configurado",
      variablesFaltantes: ["RESEND_API_KEY", "RECUPERACION_ADMIN_EMAIL_FROM"],
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("detecta variables en blanco y faltantes parciales", () => {
    const sinApiKey = new ProveedorCorreoResendAdmin({
      RESEND_API_KEY: "   ",
      RECUPERACION_ADMIN_EMAIL_FROM: "no-reply@club.example.org",
    } as unknown as NodeJS.ProcessEnv);
    const sinFrom = new ProveedorCorreoResendAdmin({
      RESEND_API_KEY: "re_test_key_secreta",
      RECUPERACION_ADMIN_EMAIL_FROM: "",
    } as unknown as NodeJS.ProcessEnv);

    expect(sinApiKey.obtenerConfiguracion()).toEqual({
      configurado: false,
      variablesFaltantes: ["RESEND_API_KEY"],
    });
    expect(sinFrom.obtenerConfiguracion()).toEqual({
      configurado: false,
      variablesFaltantes: ["RECUPERACION_ADMIN_EMAIL_FROM"],
    });
  });

  it("informa configurado cuando están ambas variables", () => {
    const proveedor = new ProveedorCorreoResendAdmin(ENV_CONFIGURADO);

    expect(proveedor.obtenerConfiguracion()).toEqual({ configurado: true });
  });

  it("envía el correo real por la API HTTP de Resend con el enlace escapado en HTML", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(respuestaJson({ id: "msg_123" }));
    const proveedor = new ProveedorCorreoResendAdmin(
      ENV_CONFIGURADO,
      fetchMock as unknown as typeof fetch,
    );
    const mensaje = {
      destinatario: "admin@club.org",
      enlace: "https://club.example.org/restablecer?token=abc&motivo=<x>\"'",
    };

    const resultado = await proveedor.enviarRecuperacionAdmin(mensaje);

    expect(resultado).toEqual({ ok: true, idMensaje: "msg_123" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      Authorization: "Bearer re_test_key_secreta",
      "Content-Type": "application/json",
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(String(init.body)) as {
      from: string;
      to: string[];
      subject: string;
      html: string;
      text: string;
    };
    expect(body.from).toBe("Club Deportivo Alsina <no-reply@club.example.org>");
    expect(body.to).toEqual(["admin@club.org"]);
    expect(body.subject).toBe(
      "Restablecer contraseña administrativa - Club Deportivo Alsina",
    );
    expect(body.html).toContain(
      "https://club.example.org/restablecer?token=abc&amp;motivo=&lt;x&gt;&quot;&#39;",
    );
    expect(body.html).not.toContain("<x>");
    expect(body.html).toContain("20 minutos");
    expect(body.text).toContain(
      "Abrí este enlace para restablecerla: https://club.example.org/restablecer?token=abc&motivo=<x>\"'",
    );
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(consoleLogSpy).not.toHaveBeenCalled();
  });

  it("tolera respuestas exitosas sin id o con JSON inválido", async () => {
    const fetchSinId = vi.fn().mockResolvedValue(respuestaJson({}));
    const proveedorSinId = new ProveedorCorreoResendAdmin(
      ENV_CONFIGURADO,
      fetchSinId as unknown as typeof fetch,
    );
    await expect(
      proveedorSinId.enviarRecuperacionAdmin(MENSAJE),
    ).resolves.toEqual({ ok: true, idMensaje: null });

    const fetchJsonRoto = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockRejectedValue(new Error("JSON inválido")),
    } as unknown as Response);
    const proveedorJsonRoto = new ProveedorCorreoResendAdmin(
      ENV_CONFIGURADO,
      fetchJsonRoto as unknown as typeof fetch,
    );
    await expect(
      proveedorJsonRoto.enviarRecuperacionAdmin(MENSAJE),
    ).resolves.toEqual({ ok: true, idMensaje: null });
  });

  it("devuelve error_envio si Resend responde no-2xx sin exponer secretos", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(respuestaJson({ message: "token secreto" }, { ok: false, status: 500 }));
    const proveedor = new ProveedorCorreoResendAdmin(
      ENV_CONFIGURADO,
      fetchMock as unknown as typeof fetch,
    );

    const resultado = await proveedor.enviarRecuperacionAdmin(MENSAJE);

    expect(resultado).toEqual({ ok: false, motivo: "error_envio" });
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(consoleLogSpy).not.toHaveBeenCalled();
  });

  it("devuelve error_envio si fetch lanza una excepción", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("red caída con token secreto"));
    const proveedor = new ProveedorCorreoResendAdmin(
      ENV_CONFIGURADO,
      fetchMock as unknown as typeof fetch,
    );

    const resultado = await proveedor.enviarRecuperacionAdmin(MENSAJE);

    expect(resultado).toEqual({ ok: false, motivo: "error_envio" });
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(consoleLogSpy).not.toHaveBeenCalled();
  });

  it("la fábrica crea un proveedor con la configuración recibida", () => {
    const proveedor = crearProveedorCorreoRecuperacionAdmin(ENV_CONFIGURADO);

    expect(proveedor.obtenerConfiguracion()).toEqual({ configurado: true });
  });
});
