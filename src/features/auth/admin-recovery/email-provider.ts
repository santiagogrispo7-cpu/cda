export type ConfiguracionCorreoRecuperacionAdmin =
  | { configurado: true }
  | { configurado: false; variablesFaltantes: string[] };

export type MensajeRecuperacionAdmin = {
  destinatario: string;
  enlace: string;
};

export type ResultadoEnvioCorreoRecuperacionAdmin =
  | { ok: true; idMensaje: string | null }
  | { ok: false; motivo: "no_configurado"; variablesFaltantes: string[] }
  | { ok: false; motivo: "error_envio" };

export interface ProveedorCorreoRecuperacionAdmin {
  obtenerConfiguracion(): ConfiguracionCorreoRecuperacionAdmin;
  enviarRecuperacionAdmin(
    mensaje: MensajeRecuperacionAdmin,
  ): Promise<ResultadoEnvioCorreoRecuperacionAdmin>;
}

type ConfiguracionResend = {
  apiKey: string;
  from: string;
};

const RESEND_API_URL = "https://api.resend.com/emails";
const RESEND_TIMEOUT_MS = 10_000;

function leerConfiguracionResend(
  env: NodeJS.ProcessEnv,
): ConfiguracionResend | { variablesFaltantes: string[] } {
  const apiKey = env.RESEND_API_KEY?.trim() ?? "";
  const from = env.RECUPERACION_ADMIN_EMAIL_FROM?.trim() ?? "";
  const variablesFaltantes: string[] = [];

  if (!apiKey) variablesFaltantes.push("RESEND_API_KEY");
  if (!from) variablesFaltantes.push("RECUPERACION_ADMIN_EMAIL_FROM");

  if (variablesFaltantes.length > 0) {
    return { variablesFaltantes };
  }

  return { apiKey, from };
}

function escaparHtml(valor: string): string {
  return valor
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function construirCuerpoCorreo(mensaje: MensajeRecuperacionAdmin) {
  const enlaceHtml = escaparHtml(mensaje.enlace);

  return {
    subject: "Restablecer contraseña administrativa - Club Deportivo Alsina",
    html: [
      "<p>Recibimos una solicitud para restablecer la contraseña de acceso administrativo de Club Deportivo Alsina.</p>",
      `<p><a href="${enlaceHtml}">Restablecer contraseña</a></p>`,
      "<p>El enlace vence en 20 minutos y se puede usar una sola vez. Si no realizaste la solicitud, ignorá este correo.</p>",
    ].join(""),
    text: [
      "Recibimos una solicitud para restablecer la contraseña de acceso administrativo de Club Deportivo Alsina.",
      "",
      `Abrí este enlace para restablecerla: ${mensaje.enlace}`,
      "",
      "El enlace vence en 20 minutos y se puede usar una sola vez. Si no realizaste la solicitud, ignorá este correo.",
    ].join("\n"),
  };
}

/**
 * Adaptador real para el envío vía API HTTP de Resend. Si faltan variables de
 * entorno devuelve no_configurado sin llamar a la red ni simular un envío.
 * Nunca registra la API key, el enlace ni el token.
 */
export class ProveedorCorreoResendAdmin implements ProveedorCorreoRecuperacionAdmin {
  constructor(
    private readonly env: NodeJS.ProcessEnv = process.env,
    private readonly fetchImpl: typeof fetch | undefined = undefined,
  ) {}

  obtenerConfiguracion(): ConfiguracionCorreoRecuperacionAdmin {
    const configuracion = leerConfiguracionResend(this.env);

    if ("variablesFaltantes" in configuracion) {
      return { configurado: false, variablesFaltantes: configuracion.variablesFaltantes };
    }

    return { configurado: true };
  }

  async enviarRecuperacionAdmin(
    mensaje: MensajeRecuperacionAdmin,
  ): Promise<ResultadoEnvioCorreoRecuperacionAdmin> {
    const configuracion = leerConfiguracionResend(this.env);

    if ("variablesFaltantes" in configuracion) {
      return {
        ok: false,
        motivo: "no_configurado",
        variablesFaltantes: configuracion.variablesFaltantes,
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);
    const fetchEjecutor = this.fetchImpl ?? fetch;
    const cuerpo = construirCuerpoCorreo(mensaje);

    try {
      const response = await fetchEjecutor(RESEND_API_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${configuracion.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: configuracion.from,
          to: [mensaje.destinatario],
          subject: cuerpo.subject,
          html: cuerpo.html,
          text: cuerpo.text,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        return { ok: false, motivo: "error_envio" };
      }

      let idMensaje: string | null = null;
      try {
        const data: unknown = await response.json();
        if (
          typeof data === "object" &&
          data !== null &&
          typeof (data as Record<string, unknown>).id === "string"
        ) {
          idMensaje = (data as Record<string, unknown>).id as string;
        }
      } catch {
        idMensaje = null;
      }

      return { ok: true, idMensaje };
    } catch {
      return { ok: false, motivo: "error_envio" };
    } finally {
      clearTimeout(timeout);
    }
  }
}

export function crearProveedorCorreoRecuperacionAdmin(
  env: NodeJS.ProcessEnv = process.env,
): ProveedorCorreoRecuperacionAdmin {
  return new ProveedorCorreoResendAdmin(env);
}
