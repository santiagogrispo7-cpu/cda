import { obtenerRolPersonalDeAppMetadata, type RolPersonal } from "./roles";
import { getSesionVerificada, type ClienteSesion } from "./session-security";

export type SesionAdministrativaNormal = {
  estado: "normal";
  userId: string;
  claims: Record<string, unknown>;
  appMetadata: Record<string, unknown>;
};

export type RespuestaBloqueoAdministrativo = {
  data: unknown;
  error: unknown;
};

export type ConsultarBloqueoAdministrativo = () =>
  | PromiseLike<RespuestaBloqueoAdministrativo>
  | RespuestaBloqueoAdministrativo;

export type ResultadoAccesoAdministrativo =
  | {
      permitido: true;
      sesion: SesionAdministrativaNormal;
      rol: RolPersonal;
    }
  | {
      permitido: false;
      motivo: "sesion" | "rol" | "bloqueado" | "error";
    };

export type OpcionesAccesoAdministrativo = {
  permitirRol?: (rol: RolPersonal) => boolean;
};

function metadataErrorSegura(error: unknown): { status?: number; code?: string } {
  if (typeof error !== "object" || error === null) {
    return {};
  }

  const record = error as Record<string, unknown>;
  return {
    status: typeof record.status === "number" ? record.status : undefined,
    code: typeof record.code === "string" ? record.code : undefined,
  };
}

/**
 * Autorización administrativa centralizada y fail-closed:
 * 1. exige una sesión normal verificada con getClaims() y AMR válido;
 * 2. valida el rol de personal desde app_metadata (y el permiso requerido);
 * 3. consulta en base el bloqueo por recuperación administrativa activa,
 *    sesiones anteriores a una recuperación completada o iat inválido.
 *
 * Cualquier error, excepción o respuesta ausente/no booleana de la consulta de
 * bloqueo deniega el acceso.
 */
export async function obtenerAccesoAdministrativo(
  cliente: ClienteSesion,
  consultarBloqueo: ConsultarBloqueoAdministrativo,
  opciones: OpcionesAccesoAdministrativo = {},
): Promise<ResultadoAccesoAdministrativo> {
  const sesion = await getSesionVerificada(cliente);

  if (sesion.estado !== "normal") {
    return { permitido: false, motivo: "sesion" };
  }

  const rol = obtenerRolPersonalDeAppMetadata(sesion.appMetadata);
  if (!rol) {
    return { permitido: false, motivo: "rol" };
  }

  if (opciones.permitirRol && !opciones.permitirRol(rol)) {
    return { permitido: false, motivo: "rol" };
  }

  try {
    const { data, error } = await consultarBloqueo();

    if (error) {
      console.error(
        "No se pudo verificar el bloqueo administrativo.",
        metadataErrorSegura(error),
      );
      return { permitido: false, motivo: "error" };
    }

    if (data === true) {
      return { permitido: false, motivo: "bloqueado" };
    }

    if (data !== false) {
      console.error(
        "La verificación de bloqueo administrativo devolvió un valor inválido.",
      );
      return { permitido: false, motivo: "error" };
    }

    return {
      permitido: true,
      sesion: {
        estado: "normal",
        userId: sesion.userId,
        claims: sesion.claims,
        appMetadata: sesion.appMetadata,
      },
      rol,
    };
  } catch {
    console.error("Error inesperado al verificar el bloqueo administrativo.");
    return { permitido: false, motivo: "error" };
  }
}
