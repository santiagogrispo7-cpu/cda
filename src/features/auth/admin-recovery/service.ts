import type { BackendRecuperacionAdmin, ErrorBackend } from "./backend";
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
  esTokenRecuperacionAdminValido,
  generarTokenRecuperacionAdmin,
  hashearTokenRecuperacionAdmin,
} from "./token";

export type ResultadoSolicitudRecuperacionAdmin =
  | { ok: true; message: string }
  | { ok: false; message: string };

export type ResultadoConsultaRecuperacionAdmin =
  | { valido: true; expiraEn: string }
  | {
      valido: false;
      motivo: "formato" | "invalido" | "expirado" | "usado" | "no_disponible";
    };

export type ResultadoRestablecerContrasenaAdmin =
  | { ok: true; message: string; redirectTo: string }
  | { ok: false; message: string };

export type DependenciasSolicitudRecuperacionAdmin = {
  backend: BackendRecuperacionAdmin | null;
  proveedorCorreo: ProveedorCorreoRecuperacionAdmin;
  obtenerOrigenSitio: () => Promise<string | undefined>;
};

export type DependenciasBackendRecuperacionAdmin = {
  backend: BackendRecuperacionAdmin | null;
};

const MOTIVO_FALLO_ENVIO_CORREO =
  "No se pudo enviar el correo de recuperación administrativa.";
const MOTIVO_FALLO_ACTUALIZACION_CONTRASENA =
  "No se pudo actualizar la contraseña administrativa.";
const MOTIVO_FALLO_REVOCACION_SESIONES =
  "No se pudieron revocar las sesiones administrativas.";
const MOTIVO_FALLO_COMPLETAR =
  "No se pudo completar el proceso de recuperación administrativa.";
const REDIRECT_LOGIN_ADMIN = "/admin/login?contrasena-actualizada=1";

function metadataErrorBackend(error: ErrorBackend): {
  tipo: ErrorBackend["tipo"];
  codigo?: string;
  estado?: number;
} {
  return {
    tipo: error.tipo,
    codigo: "codigo" in error ? error.codigo : undefined,
    estado: error.tipo === "auth" ? error.estado : undefined,
  };
}

function metadataErrorDesconocida(error: unknown): {
  nombre?: string;
  codigo?: string;
} {
  if (typeof error !== "object" || error === null) {
    return {};
  }

  const record = error as Record<string, unknown>;
  return {
    nombre: typeof record.name === "string" ? record.name : undefined,
    codigo: typeof record.code === "string" ? record.code : undefined,
  };
}

function registrarErrorBackend(mensaje: string, error: ErrorBackend): void {
  console.error(mensaje, metadataErrorBackend(error));
}

function normalizarOrigenSitio(origen: string | undefined): string | undefined {
  const valor = origen?.trim();
  if (!valor) {
    return undefined;
  }

  try {
    const url = new URL(valor);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return undefined;
    }
    if (url.username || url.password) {
      return undefined;
    }
    return url.origin;
  } catch {
    return undefined;
  }
}

function construirEnlaceRecuperacionAdmin(origen: string, token: string): string {
  const url = new URL("/admin/restablecer-contrasena", origen);
  url.searchParams.set("token", token);
  return url.toString();
}

function ajustarMotivo(motivo: string): string {
  return motivo.slice(0, 300);
}

async function marcarProcesoFallido(
  backend: BackendRecuperacionAdmin,
  procesoId: string,
  motivo: string,
): Promise<void> {
  try {
    const resultado = await backend.fallar(procesoId, ajustarMotivo(motivo));

    if (!resultado.ok) {
      registrarErrorBackend(
        "No se pudo marcar como fallido el proceso de recuperación administrativa.",
        resultado.error,
      );
      return;
    }

    if (resultado.data.resultado !== "fallida") {
      console.error(
        "El proceso de recuperación administrativa no pudo marcarse como fallido.",
        { resultado: resultado.data.resultado },
      );
    }
  } catch (error) {
    console.error(
      "Error inesperado al marcar como fallido el proceso de recuperación administrativa.",
      metadataErrorDesconocida(error),
    );
  }
}

export async function solicitarRecuperacionAdminServicio(
  email: string,
  dependencias: DependenciasSolicitudRecuperacionAdmin,
): Promise<ResultadoSolicitudRecuperacionAdmin> {
  const configuracionCorreo = dependencias.proveedorCorreo.obtenerConfiguracion();

  if (!configuracionCorreo.configurado) {
    console.error(
      "La recuperación administrativa no está configurada: faltan variables de entorno del proveedor de correo.",
      { variablesFaltantes: configuracionCorreo.variablesFaltantes },
    );
    return { ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN };
  }

  if (!dependencias.backend) {
    console.error(
      "La recuperación administrativa no está configurada: falta el cliente administrativo de Supabase.",
    );
    return { ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN };
  }

  let origen: string | undefined;
  try {
    origen = normalizarOrigenSitio(await dependencias.obtenerOrigenSitio());
  } catch (error) {
    console.error(
      "Error inesperado al determinar el origen del sitio para la recuperación administrativa.",
      metadataErrorDesconocida(error),
    );
    origen = undefined;
  }

  if (!origen) {
    console.error(
      "No se pudo determinar un origen válido para el enlace de recuperación administrativa.",
    );
    return { ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN };
  }

  const backend = dependencias.backend;
  const emailNormalizado = email.trim();
  const token = generarTokenRecuperacionAdmin();
  const tokenHash = hashearTokenRecuperacionAdmin(token);

  let solicitud;
  try {
    solicitud = await backend.solicitar({ email: emailNormalizado, tokenHash });
  } catch (error) {
    console.error(
      "Error inesperado al solicitar la recuperación administrativa.",
      metadataErrorDesconocida(error),
    );
    return { ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN };
  }

  if (!solicitud.ok) {
    registrarErrorBackend("Error al solicitar la recuperación administrativa.", solicitud.error);
    return { ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN };
  }

  if (solicitud.data.resultado === "no_encontrado") {
    return { ok: true, message: MENSAJE_RECUPERACION_ADMIN_ENVIADA };
  }

  if (solicitud.data.resultado === "en_proceso") {
    return { ok: true, message: MENSAJE_RECUPERACION_ADMIN_ENVIADA };
  }

  const procesoId = solicitud.data.proceso_id;
  const enlace = construirEnlaceRecuperacionAdmin(origen, token);

  let envio;
  try {
    envio = await dependencias.proveedorCorreo.enviarRecuperacionAdmin({
      destinatario: emailNormalizado,
      enlace,
    });
  } catch (error) {
    console.error(
      "Error inesperado al enviar el correo de recuperación administrativa.",
      metadataErrorDesconocida(error),
    );
    await marcarProcesoFallido(backend, procesoId, MOTIVO_FALLO_ENVIO_CORREO);
    return { ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN };
  }

  if (!envio.ok) {
    if (envio.motivo === "no_configurado") {
      console.error(
        "El proveedor de correo de recuperación administrativa dejó de estar configurado al enviar.",
        { variablesFaltantes: envio.variablesFaltantes },
      );
    } else {
      console.error("No se pudo enviar el correo de recuperación administrativa.", {
        motivo: envio.motivo,
      });
    }
    await marcarProcesoFallido(backend, procesoId, MOTIVO_FALLO_ENVIO_CORREO);
    return { ok: false, message: MENSAJE_ERROR_RECUPERACION_ADMIN };
  }

  return { ok: true, message: MENSAJE_RECUPERACION_ADMIN_ENVIADA };
}

export async function consultarRecuperacionAdminServicio(
  token: unknown,
  dependencias: DependenciasBackendRecuperacionAdmin,
): Promise<ResultadoConsultaRecuperacionAdmin> {
  if (!esTokenRecuperacionAdminValido(token)) {
    return { valido: false, motivo: "formato" };
  }

  if (!dependencias.backend) {
    console.error(
      "La consulta de recuperación administrativa no está configurada: falta el cliente administrativo de Supabase.",
    );
    return { valido: false, motivo: "no_disponible" };
  }

  const tokenHash = hashearTokenRecuperacionAdmin(token);
  let consulta;
  try {
    consulta = await dependencias.backend.consultar(tokenHash);
  } catch (error) {
    console.error(
      "Error inesperado al consultar el enlace de recuperación administrativa.",
      metadataErrorDesconocida(error),
    );
    return { valido: false, motivo: "no_disponible" };
  }

  if (!consulta.ok) {
    registrarErrorBackend("Error al consultar el enlace de recuperación administrativa.", consulta.error);
    return { valido: false, motivo: "no_disponible" };
  }

  switch (consulta.data.resultado) {
    case "valido":
      return { valido: true, expiraEn: consulta.data.expira_en };
    case "usado":
      return { valido: false, motivo: "usado" };
    case "expirado":
      return { valido: false, motivo: "expirado" };
    case "invalido":
    default:
      return { valido: false, motivo: "invalido" };
  }
}

export async function restablecerContrasenaAdminServicio(
  input: { token: string; password: string },
  dependencias: DependenciasBackendRecuperacionAdmin,
): Promise<ResultadoRestablecerContrasenaAdmin> {
  if (!esTokenRecuperacionAdminValido(input.token)) {
    return { ok: false, message: MENSAJE_ENLACE_ADMIN_INVALIDO };
  }

  if (!dependencias.backend) {
    console.error(
      "El restablecimiento administrativo no está configurado: falta el cliente administrativo de Supabase.",
    );
    return { ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN };
  }

  const backend = dependencias.backend;
  const tokenHash = hashearTokenRecuperacionAdmin(input.token);

  let consumo;
  try {
    consumo = await backend.consumir(tokenHash);
  } catch (error) {
    console.error(
      "Error inesperado al consumir el token de recuperación administrativa.",
      metadataErrorDesconocida(error),
    );
    return { ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN };
  }

  if (!consumo.ok) {
    registrarErrorBackend("Error al consumir el token de recuperación administrativa.", consumo.error);
    return { ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN };
  }

  if (consumo.data.resultado !== "consumido") {
    if (consumo.data.resultado === "no_autorizado") {
      console.error(
        "La cuenta ya no tiene autorización administrativa al consumir el token de recuperación.",
      );
    }
    return { ok: false, message: MENSAJE_ENLACE_ADMIN_INVALIDO };
  }

  const procesoId = consumo.data.proceso_id;
  const userId = consumo.data.user_id;

  let actualizacion;
  try {
    actualizacion = await backend.actualizarContrasena(userId, input.password);
  } catch (error) {
    console.error(
      "Error inesperado al actualizar la contraseña administrativa.",
      metadataErrorDesconocida(error),
    );
    await marcarProcesoFallido(backend, procesoId, MOTIVO_FALLO_ACTUALIZACION_CONTRASENA);
    return { ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN };
  }

  if (!actualizacion.ok) {
    await marcarProcesoFallido(backend, procesoId, MOTIVO_FALLO_ACTUALIZACION_CONTRASENA);

    if (actualizacion.error.tipo === "auth") {
      if (actualizacion.error.codigo === "same_password") {
        return { ok: false, message: MENSAJE_CONTRASENA_REPETIDA_ADMIN };
      }
      if (actualizacion.error.codigo === "weak_password") {
        return { ok: false, message: MENSAJE_CONTRASENA_DEBIL_ADMIN };
      }
      if (actualizacion.error.estado === 429) {
        return { ok: false, message: MENSAJE_RATE_LIMIT_ADMIN };
      }
    }

    registrarErrorBackend(
      "Error al actualizar la contraseña administrativa.",
      actualizacion.error,
    );
    return { ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN };
  }

  let revocacion;
  try {
    revocacion = await backend.revocarSesiones(userId);
  } catch (error) {
    console.error(
      "Error inesperado al revocar las sesiones administrativas.",
      metadataErrorDesconocida(error),
    );
    await marcarProcesoFallido(backend, procesoId, MOTIVO_FALLO_REVOCACION_SESIONES);
    return { ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN };
  }

  if (!revocacion.ok) {
    registrarErrorBackend("Error al revocar las sesiones administrativas.", revocacion.error);
    await marcarProcesoFallido(backend, procesoId, MOTIVO_FALLO_REVOCACION_SESIONES);
    return { ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN };
  }

  let completado;
  try {
    completado = await backend.completar(procesoId);
  } catch (error) {
    console.error(
      "Error inesperado al completar la recuperación administrativa.",
      metadataErrorDesconocida(error),
    );
    await marcarProcesoFallido(backend, procesoId, MOTIVO_FALLO_COMPLETAR);
    return { ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN };
  }

  if (!completado.ok) {
    registrarErrorBackend("Error al completar la recuperación administrativa.", completado.error);
    await marcarProcesoFallido(backend, procesoId, MOTIVO_FALLO_COMPLETAR);
    return { ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN };
  }

  if (completado.data.resultado !== "completado") {
    console.error("El proceso de recuperación administrativa no pudo completarse.", {
      resultado: completado.data.resultado,
    });
    await marcarProcesoFallido(backend, procesoId, MOTIVO_FALLO_COMPLETAR);
    return { ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN };
  }

  return {
    ok: true,
    message: MENSAJE_CONTRASENA_ADMIN_ACTUALIZADA,
    redirectTo: REDIRECT_LOGIN_ADMIN,
  };
}
