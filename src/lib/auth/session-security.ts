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
  | { estado: "invalida" | "sin_sesion" };

export type ClienteSesion = {
  auth: {
    getClaims: () => Promise<{
      data: { claims: unknown } | null;
      error: unknown;
    }>;
  };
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

/**
 * Verifica la sesión usando `getClaims()` (JWT firmado por Supabase) y la
 * clasifica según los claims y el AMR. Ante errores o excepciones deniega de
 * forma segura sin exponer tokens ni datos personales en los logs.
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

    return {
      estado: clasificacion.estado,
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
