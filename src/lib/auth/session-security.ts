export type EstadoAmr = "normal" | "recuperacion" | "invalida";

export type ClaimsClasificados =
  | {
      valido: true;
      estado: "normal" | "recuperacion";
      userId: string;
      appMetadata: Record<string, unknown>;
      claims: Record<string, unknown>;
    }
  | { valido: false };

export type SesionVerificada =
  | {
      estado: "normal" | "recuperacion";
      userId: string;
      claims: Record<string, unknown>;
      appMetadata: Record<string, unknown>;
    }
  | { estado: "invalida" }
  | { estado: "sin_sesion" };

export type ClienteSesion = {
  auth: {
    getClaims: () => Promise<{
      data: { claims: unknown } | null;
      error: unknown;
    }>;
  };
  rpc: (
    nombre: string,
    parametros?: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: unknown }>;
};

function esObjeto(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Clasifica el AMR de forma estricta y fail-closed: cualquier entrada ausente,
 * vacía o malformada invalida la sesión; si alguna entrada es `recovery`,
 * prevalece la clasificación de recuperación.
 */
export function clasificarAmr(amr: unknown): EstadoAmr {
  if (!Array.isArray(amr) || amr.length === 0) {
    return "invalida";
  }

  let tieneRecovery = false;

  for (const entrada of amr) {
    let metodo: string;

    if (typeof entrada === "string") {
      metodo = entrada;
    } else if (esObjeto(entrada) && typeof entrada.method === "string") {
      metodo = entrada.method;
    } else {
      return "invalida";
    }

    const normalizado = metodo.trim().toLowerCase();
    if (!normalizado) {
      return "invalida";
    }

    if (normalizado === "recovery") {
      tieneRecovery = true;
    }
  }

  return tieneRecovery ? "recuperacion" : "normal";
}

/**
 * Indica si un AMR válido contiene un método puntual. Se usa para saber cuándo
 * una sesión clasificada como normal podría tener además una autorización
 * explícita de recuperación (GoTrue emite AMR `otp` para token_hash recovery).
 */
export function amrIncluyeMetodo(amr: unknown, metodoBuscado: string): boolean {
  if (!Array.isArray(amr) || amr.length === 0) {
    return false;
  }

  const objetivo = metodoBuscado.trim().toLowerCase();
  if (!objetivo) {
    return false;
  }

  for (const entrada of amr) {
    let metodo: string;

    if (typeof entrada === "string") {
      metodo = entrada;
    } else if (esObjeto(entrada) && typeof entrada.method === "string") {
      metodo = entrada.method;
    } else {
      return false;
    }

    const normalizado = metodo.trim().toLowerCase();
    if (!normalizado) {
      return false;
    }

    if (normalizado === objetivo) {
      return true;
    }
  }

  return false;
}

export function getSessionIdDeClaims(claims: Record<string, unknown>): string | null {
  const sessionId = claims.session_id;
  if (typeof sessionId !== "string") {
    return null;
  }

  const normalizado = sessionId.trim();
  return normalizado ? normalizado : null;
}

/**
 * Valida los claims verificados: `sub` debe ser un identificador no vacío,
 * `app_metadata` es opcional pero, si existe, debe ser un objeto.
 */
export function clasificarClaims(claims: unknown): ClaimsClasificados {
  if (!esObjeto(claims)) {
    return { valido: false };
  }

  const userId = claims.sub;
  if (typeof userId !== "string" || !userId.trim()) {
    return { valido: false };
  }

  let appMetadata: Record<string, unknown> = {};
  if (claims.app_metadata !== undefined && claims.app_metadata !== null) {
    if (!esObjeto(claims.app_metadata)) {
      return { valido: false };
    }
    appMetadata = claims.app_metadata;
  }

  const estado = clasificarAmr(claims.amr);
  if (estado === "invalida") {
    return { valido: false };
  }

  return {
    valido: true,
    estado,
    userId,
    appMetadata,
    claims,
  };
}

function getErrorMetadata(error: unknown): { status?: number; code?: string } {
  if (!esObjeto(error)) {
    return {};
  }

  return {
    status: typeof error.status === "number" ? error.status : undefined,
    code: typeof error.code === "string" ? error.code : undefined,
  };
}

function esErrorSinSesion(error: unknown): boolean {
  if (!esObjeto(error)) {
    return false;
  }

  const name = typeof error.name === "string" ? error.name : "";
  const code = typeof error.code === "string" ? error.code.toLowerCase() : "";
  const message = typeof error.message === "string" ? error.message.toLowerCase() : "";

  return (
    name === "AuthSessionMissingError" ||
    code === "session_not_found" ||
    code === "refresh_token_not_found" ||
    message.includes("auth session missing")
  );
}

type ResultadoPredicadoRecuperacion = "verdadero" | "falso" | "error";

type PredicadoRecuperacion =
  | "sesion_recuperacion_autorizada"
  | "sesion_recuperacion_registrada";

async function consultarPredicadoRecuperacion(
  cliente: ClienteSesion,
  nombre: PredicadoRecuperacion,
): Promise<ResultadoPredicadoRecuperacion> {
  const mensajes =
    nombre === "sesion_recuperacion_autorizada"
      ? {
          error: "Error al verificar la autorización de recuperación.",
          respuestaInvalida:
            "La verificación de la autorización de recuperación devolvió un valor inválido.",
          inesperado:
            "Error inesperado al verificar la autorización de recuperación.",
        }
      : {
          error: "Error al verificar el registro de recuperación.",
          respuestaInvalida:
            "La verificación del registro de recuperación devolvió un valor inválido.",
          inesperado:
            "Error inesperado al verificar el registro de recuperación.",
        };

  try {
    const { data, error } = await cliente.rpc(nombre);

    if (error) {
      console.error(mensajes.error, getErrorMetadata(error));
      return "error";
    }

    if (data === true) {
      return "verdadero";
    }

    if (data === false) {
      return "falso";
    }

    console.error(mensajes.respuestaInvalida);
    return "error";
  } catch (error) {
    console.error(mensajes.inesperado, getErrorMetadata(error));
    return "error";
  }
}

/**
 * Verifica la sesión usando `getClaims()` (JWT firmado por Supabase) y la
 * clasifica según los claims, el AMR y la autorización privada de recuperación.
 * Un AMR `otp` solo se considera recuperación si la base confirma una
 * autorización vigente para el usuario y session_id exactos del JWT. Si la
 * sesión ya fue registrada como recuperación pero su autorización venció o se
 * revocó, se invalida para impedir que se degrade a una sesión normal. Ante
 * errores o excepciones deniega de forma segura sin exponer tokens ni datos
 * personales en los logs.
 */
export async function getSesionVerificada(
  cliente: ClienteSesion,
): Promise<SesionVerificada> {
  try {
    const { data, error } = await cliente.auth.getClaims();

    if (error) {
      if (esErrorSinSesion(error)) {
        return { estado: "sin_sesion" };
      }

      console.error(
        "Error al verificar la sesión con Supabase Auth.",
        getErrorMetadata(error),
      );
      return { estado: "invalida" };
    }

    const claims = data?.claims;
    if (claims === null || claims === undefined) {
      return { estado: "sin_sesion" };
    }

    const clasificacion = clasificarClaims(claims);
    if (!clasificacion.valido) {
      return { estado: "invalida" };
    }

    let estado = clasificacion.estado;

    if (
      estado === "normal" &&
      amrIncluyeMetodo(clasificacion.claims.amr, "otp")
    ) {
      const autorizacion = await consultarPredicadoRecuperacion(
        cliente,
        "sesion_recuperacion_autorizada",
      );
      if (autorizacion === "error") {
        return { estado: "invalida" };
      }

      if (autorizacion === "verdadero") {
        estado = "recuperacion";
      } else {
        const registro = await consultarPredicadoRecuperacion(
          cliente,
          "sesion_recuperacion_registrada",
        );
        if (registro === "error" || registro === "verdadero") {
          return { estado: "invalida" };
        }
      }
    }

    return {
      estado,
      userId: clasificacion.userId,
      claims: clasificacion.claims,
      appMetadata: clasificacion.appMetadata,
    };
  } catch (error) {
    console.error(
      "Error inesperado al verificar la sesión con Supabase Auth.",
      getErrorMetadata(error),
    );
    return { estado: "invalida" };
  }
}
