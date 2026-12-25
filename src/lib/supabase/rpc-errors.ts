export type MapeoErrorRpc = Readonly<{
  /** Fragmento exacto del mensaje controlado por la migración/RPC. */
  fragmento: string;
  /** Mensaje seguro en español para mostrar en la interfaz. */
  mensaje: string;
  /** Campo del formulario asociado, cuando corresponde. */
  campo?: string;
}>;

export type ErrorRpcTraducido = {
  error: string;
  fieldErrors?: Partial<Record<string, string>>;
};

function mensajeRpcSeguro(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;

  const mensaje = (error as { message?: unknown }).message;
  return typeof mensaje === "string" ? mensaje : undefined;
}

/**
 * Traduce únicamente mensajes conocidos de las RPC. Cualquier detalle interno,
 * SQL o error inesperado se reemplaza por el mensaje general seguro.
 */
export function traducirErrorRpc(
  error: unknown,
  mapeos: readonly MapeoErrorRpc[],
  mensajeGeneral: string,
): ErrorRpcTraducido {
  const mensaje = mensajeRpcSeguro(error);
  if (!mensaje) return { error: mensajeGeneral };

  const coincidencia = mapeos.find(({ fragmento }) => mensaje.includes(fragmento));
  if (!coincidencia) return { error: mensajeGeneral };

  if (coincidencia.campo) {
    return {
      error: coincidencia.mensaje,
      fieldErrors: { [coincidencia.campo]: coincidencia.mensaje },
    };
  }

  return { error: coincidencia.mensaje };
}
