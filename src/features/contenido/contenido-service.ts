import { requerirGestionContenido } from "@/lib/auth/require-admin";
import type { ResultadoServicio } from "@/lib/resultados";
import { traducirErrorRpc, type MapeoErrorRpc } from "@/lib/supabase/rpc-errors";
import { extractFieldErrors } from "@/lib/validation/field-errors";
import { publicacionAdminSchema, type PublicacionAdmin } from "@/types/contenido";
import {
  MENSAJES_CONTENIDO,
  MENSAJE_ERROR_GENERAL_CONTENIDO,
  actualizarContenidoSchema,
  contenidoInputSchema,
  convertirPublicadoHastaLocal,
  crearPayloadContenido,
  despublicarContenidoSchema,
  publicarContenidoSchema,
  type CampoContenidoFormulario,
} from "./contenido-schema";

export { MENSAJE_ERROR_GENERAL_CONTENIDO } from "./contenido-schema";

const ERRORES_RPC: readonly MapeoErrorRpc[] = [
  { fragmento: "No autorizado", mensaje: "No autorizado." },
  {
    fragmento: "El tipo de contenido es inválido",
    mensaje: MENSAJES_CONTENIDO.tipoInvalido,
    campo: "tipo",
  },
  {
    fragmento: "El título es obligatorio",
    mensaje: MENSAJES_CONTENIDO.tituloObligatorio,
    campo: "titulo",
  },
  {
    fragmento: "El título admite hasta",
    mensaje: MENSAJES_CONTENIDO.tituloLargo,
    campo: "titulo",
  },
  {
    fragmento: "El resumen es obligatorio",
    mensaje: MENSAJES_CONTENIDO.resumenObligatorio,
    campo: "resumen",
  },
  {
    fragmento: "El resumen admite hasta",
    mensaje: MENSAJES_CONTENIDO.resumenLargo,
    campo: "resumen",
  },
  {
    fragmento: "El cuerpo es obligatorio",
    mensaje: MENSAJES_CONTENIDO.cuerpoObligatorio,
    campo: "cuerpo",
  },
  {
    fragmento: "El cuerpo admite hasta",
    mensaje: MENSAJES_CONTENIDO.cuerpoLargo,
    campo: "cuerpo",
  },
  {
    fragmento: "El lugar admite hasta",
    mensaje: MENSAJES_CONTENIDO.lugarLargo,
    campo: "lugar",
  },
  {
    fragmento: "El lugar es inválido",
    mensaje: MENSAJES_CONTENIDO.lugarLargo,
    campo: "lugar",
  },
  {
    fragmento: "El enlace externo admite hasta",
    mensaje: MENSAJES_CONTENIDO.enlaceLargo,
    campo: "enlace_externo",
  },
  {
    fragmento: "El enlace externo es inválido",
    mensaje: MENSAJES_CONTENIDO.enlaceLargo,
    campo: "enlace_externo",
  },
  {
    fragmento: "La fecha del evento es obligatoria",
    mensaje: MENSAJES_CONTENIDO.fechaEventoObligatoria,
    campo: "fecha_evento",
  },
  {
    fragmento: "La fecha del evento es inválida",
    mensaje: MENSAJES_CONTENIDO.fechaEventoInvalida,
    campo: "fecha_evento",
  },
  {
    fragmento: "La hora del evento es inválida",
    mensaje: MENSAJES_CONTENIDO.horaEventoInvalida,
    campo: "hora_evento",
  },
  {
    fragmento: "La fecha del evento solo aplica a eventos y fiestas",
    mensaje: MENSAJES_CONTENIDO.fechaSoloEventos,
    campo: "fecha_evento",
  },
  {
    fragmento: "La hora del evento solo aplica a eventos y fiestas",
    mensaje: MENSAJES_CONTENIDO.horaSoloEventos,
    campo: "hora_evento",
  },
  {
    fragmento: "El lugar solo aplica a eventos y fiestas",
    mensaje: MENSAJES_CONTENIDO.lugarSoloEventos,
    campo: "lugar",
  },
  {
    fragmento: "La fecha, la hora y el lugar solo aplican a eventos y fiestas",
    mensaje: MENSAJES_CONTENIDO.fechaSoloEventos,
    campo: "fecha_evento",
  },
  {
    fragmento: "El enlace externo solo aplica a publicidades",
    mensaje: MENSAJES_CONTENIDO.enlaceSoloPublicidades,
    campo: "enlace_externo",
  },
  {
    fragmento: "El enlace externo debe ser una URL válida",
    mensaje: MENSAJES_CONTENIDO.enlaceInvalido,
    campo: "enlace_externo",
  },
  {
    fragmento: "La fecha de finalización no es válida",
    mensaje: MENSAJES_CONTENIDO.finalizacionInvalida,
    campo: "publicado_hasta",
  },
  {
    fragmento: "La fecha de finalización debe ser posterior a la fecha de publicación",
    mensaje: "La fecha de finalización debe ser posterior a la fecha de publicación.",
    campo: "publicado_hasta",
  },
  {
    fragmento: "La fecha de finalización debe ser posterior al momento actual",
    mensaje: "La fecha de finalización debe ser posterior al momento actual.",
    campo: "publicado_hasta",
  },
  {
    fragmento: "Solo una publicación publicada puede tener fecha de finalización",
    mensaje: "Solo una publicación publicada puede tener fecha de finalización.",
    campo: "publicado_hasta",
  },
  {
    fragmento: "La publicación no existe",
    mensaje: "La publicación no existe.",
  },
  {
    fragmento: "La publicación ya está publicada",
    mensaje: "La publicación ya está publicada.",
  },
  {
    fragmento: "La publicación ya es un borrador",
    mensaje: "La publicación ya es un borrador.",
  },
  {
    fragmento: "El estado se modifica publicando o despublicando",
    mensaje: "El estado se modifica publicando o despublicando la publicación.",
  },
  {
    fragmento: "La fecha de finalización solo se define al publicar",
    mensaje: "La fecha de finalización solo se define al publicar.",
  },
];

function errorDeValidacion(error: Parameters<typeof extractFieldErrors>[0]) {
  const fieldErrors = extractFieldErrors<CampoContenidoFormulario>(error);
  const primerError = Object.values(fieldErrors)[0];
  return {
    ok: false as const,
    error: primerError ?? MENSAJES_CONTENIDO.revisarDatos,
    fieldErrors,
  };
}

function parsearPublicacion(data: unknown): PublicacionAdmin | null {
  const publicacion = publicacionAdminSchema.safeParse(data);
  if (!publicacion.success) {
    console.error("La operación de contenido devolvió un resultado inesperado.");
    return null;
  }
  return publicacion.data;
}

export async function crearContenido(input: unknown): Promise<ResultadoServicio<PublicacionAdmin>> {
  const parsed = contenidoInputSchema.safeParse(input);
  if (!parsed.success) return errorDeValidacion(parsed.error);

  const acceso = await requerirGestionContenido();
  if (!acceso.ok) return acceso;

  let data: unknown;
  let error: unknown;
  try {
    const resultado = await acceso.supabase.rpc("crear_contenido", {
      p_datos: crearPayloadContenido(parsed.data),
    });
    data = resultado.data;
    error = resultado.error;
  } catch {
    console.error("Error inesperado al crear una publicación de contenido.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_CONTENIDO };
  }

  if (error) {
    return {
      ok: false,
      ...traducirErrorRpc(error, ERRORES_RPC, MENSAJE_ERROR_GENERAL_CONTENIDO),
    };
  }

  const publicacion = parsearPublicacion(data);
  if (!publicacion) return { ok: false, error: MENSAJE_ERROR_GENERAL_CONTENIDO };

  return { ok: true, data: publicacion };
}

export async function actualizarContenido(
  input: unknown,
): Promise<ResultadoServicio<PublicacionAdmin>> {
  const parsed = actualizarContenidoSchema.safeParse(input);
  if (!parsed.success) return errorDeValidacion(parsed.error);

  const acceso = await requerirGestionContenido();
  if (!acceso.ok) return acceso;

  const payload: Record<string, string | null> = crearPayloadContenido(parsed.data);
  if (parsed.data.publicado_hasta !== undefined) {
    payload.publicado_hasta = convertirPublicadoHastaLocal(parsed.data.publicado_hasta);
  }

  let data: unknown;
  let error: unknown;
  try {
    const resultado = await acceso.supabase.rpc("actualizar_contenido", {
      p_id: parsed.data.id,
      p_datos: payload,
    });
    data = resultado.data;
    error = resultado.error;
  } catch {
    console.error("Error inesperado al actualizar una publicación de contenido.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_CONTENIDO };
  }

  if (error) {
    return {
      ok: false,
      ...traducirErrorRpc(error, ERRORES_RPC, MENSAJE_ERROR_GENERAL_CONTENIDO),
    };
  }

  const publicacion = parsearPublicacion(data);
  if (!publicacion) return { ok: false, error: MENSAJE_ERROR_GENERAL_CONTENIDO };

  return { ok: true, data: publicacion };
}

export async function publicarContenido(
  input: unknown,
): Promise<ResultadoServicio<PublicacionAdmin>> {
  const parsed = publicarContenidoSchema.safeParse(input);
  if (!parsed.success) return errorDeValidacion(parsed.error);

  const acceso = await requerirGestionContenido();
  if (!acceso.ok) return acceso;

  const publicadoHasta =
    parsed.data.publicado_hasta !== undefined
      ? convertirPublicadoHastaLocal(parsed.data.publicado_hasta)
      : null;

  let data: unknown;
  let error: unknown;
  try {
    const resultado = await acceso.supabase.rpc("publicar_contenido", {
      p_id: parsed.data.id,
      p_publicado_hasta: publicadoHasta,
    });
    data = resultado.data;
    error = resultado.error;
  } catch {
    console.error("Error inesperado al publicar una publicación de contenido.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_CONTENIDO };
  }

  if (error) {
    return {
      ok: false,
      ...traducirErrorRpc(error, ERRORES_RPC, MENSAJE_ERROR_GENERAL_CONTENIDO),
    };
  }

  const publicacion = parsearPublicacion(data);
  if (!publicacion) return { ok: false, error: MENSAJE_ERROR_GENERAL_CONTENIDO };

  return { ok: true, data: publicacion };
}

export async function despublicarContenido(
  input: unknown,
): Promise<ResultadoServicio<PublicacionAdmin>> {
  const parsed = despublicarContenidoSchema.safeParse(input);
  if (!parsed.success) return errorDeValidacion(parsed.error);

  const acceso = await requerirGestionContenido();
  if (!acceso.ok) return acceso;

  let data: unknown;
  let error: unknown;
  try {
    const resultado = await acceso.supabase.rpc("despublicar_contenido", {
      p_id: parsed.data.id,
    });
    data = resultado.data;
    error = resultado.error;
  } catch {
    console.error("Error inesperado al despublicar una publicación de contenido.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_CONTENIDO };
  }

  if (error) {
    return {
      ok: false,
      ...traducirErrorRpc(error, ERRORES_RPC, MENSAJE_ERROR_GENERAL_CONTENIDO),
    };
  }

  const publicacion = parsearPublicacion(data);
  if (!publicacion) return { ok: false, error: MENSAJE_ERROR_GENERAL_CONTENIDO };

  return { ok: true, data: publicacion };
}
