import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { interpretarSeccionContenido, type SeccionContenido } from "@/components/layout/admin-nav";
import {
  COLUMNAS_EVENTO_CONTENIDO_ADMIN,
  COLUMNAS_PUBLICACION_ADMIN,
  ETIQUETAS_CAMPO_CONTENIDO,
  ETIQUETAS_TIPO_CONTENIDO,
  eventoContenidoAdminSchema,
  publicacionAdminSchema,
  type EstadoContenido,
  type EventoContenidoAdmin,
  type PublicacionAdmin,
  type TipoContenido,
} from "@/types/contenido";

export const MAX_PUBLICACIONES_ADMIN = 100;
export const MAX_EVENTOS_CONTENIDO_ADMIN = 500;

export const MENSAJE_ERROR_CARGA_CONTENIDO =
  "No pudimos cargar las publicaciones. Intentá nuevamente en unos minutos.";
export const MENSAJE_ERROR_HISTORIAL_CONTENIDO = "No pudimos cargar el historial de cambios.";

export const TIPOS_POR_SECCION: Readonly<Record<SeccionContenido, TipoContenido>> = Object.freeze({
  noticias: "noticia",
  eventos: "evento",
  fiestas: "fiesta",
  publicidades: "publicidad",
  novedades: "novedad",
});

export const SECCION_POR_TIPO: Readonly<Record<TipoContenido, SeccionContenido>> = Object.freeze({
  noticia: "noticias",
  evento: "eventos",
  fiesta: "fiestas",
  publicidad: "publicidades",
  novedad: "novedades",
});

export const ESTADOS_FILTRO_CONTENIDO = ["todos", "borrador", "publicado"] as const;
export type EstadoFiltroContenido = (typeof ESTADOS_FILTRO_CONTENIDO)[number];

export type FiltrosContenido = {
  seccion: SeccionContenido;
  tipo: TipoContenido;
  estado: EstadoContenido | null;
};

export type ParametrosBusquedaContenido = {
  section?: string | string[];
  estado?: string | string[];
};

export type ResultadoListadoContenidoAdmin =
  { ok: true; publicaciones: PublicacionAdmin[] } | { ok: false; error: string };

export type ResultadoHistorialContenidoAdmin =
  { ok: true; historial: Record<string, EventoContenidoAdmin[]> } | { ok: false; error: string };

function primerValor(valor: string | string[] | undefined): string | undefined {
  return Array.isArray(valor) ? valor[0] : valor;
}

/** Interpreta los filtros de tipo (sección) y estado desde la URL. */
export function interpretarFiltrosContenido(
  params: ParametrosBusquedaContenido = {},
): FiltrosContenido {
  const seccion = interpretarSeccionContenido(params.section);
  const estadoCandidato = primerValor(params.estado);
  const estado =
    estadoCandidato === "borrador" || estadoCandidato === "publicado" ? estadoCandidato : null;

  return {
    seccion,
    tipo: TIPOS_POR_SECCION[seccion],
    estado,
  };
}

/** Construye la URL del panel conservando el tipo (sección) y el estado. */
export function construirUrlContenido(
  filtros: Pick<FiltrosContenido, "seccion" | "estado">,
): string {
  const params = new URLSearchParams({ section: filtros.seccion });
  if (filtros.estado) {
    params.set("estado", filtros.estado);
  }
  return `/admin/contenido?${params.toString()}`;
}

function normalizarPublicacion(publicacion: PublicacionAdmin): PublicacionAdmin {
  return {
    ...publicacion,
    hora_evento:
      publicacion.hora_evento && publicacion.hora_evento.length >= 5
        ? publicacion.hora_evento.slice(0, 5)
        : publicacion.hora_evento,
  };
}

/**
 * Lista las publicaciones administrables de un tipo, opcionalmente filtradas
 * por estado. Selecciona solo columnas explícitas y valida la respuesta.
 */
export async function listarPublicacionesAdmin(
  supabase: SupabaseClient,
  filtros: FiltrosContenido,
): Promise<ResultadoListadoContenidoAdmin> {
  let data: unknown;
  let error: unknown;

  try {
    let consulta = supabase
      .from("contenido_publicaciones")
      .select(COLUMNAS_PUBLICACION_ADMIN)
      .eq("tipo", filtros.tipo);

    if (filtros.estado) {
      consulta = consulta.eq("estado", filtros.estado);
    }

    const resultado = await consulta
      .order("actualizado_en", { ascending: false })
      .order("id", { ascending: false })
      .limit(MAX_PUBLICACIONES_ADMIN);
    data = resultado.data;
    error = resultado.error;
  } catch {
    console.error("Error inesperado al listar publicaciones de contenido.");
    return { ok: false, error: MENSAJE_ERROR_CARGA_CONTENIDO };
  }

  if (error) {
    const code = (error as { code?: unknown }).code;
    console.error("Error al listar publicaciones de contenido.", {
      code: typeof code === "string" ? code : null,
    });
    return { ok: false, error: MENSAJE_ERROR_CARGA_CONTENIDO };
  }

  const parsed = z.array(publicacionAdminSchema).safeParse(data);
  if (!parsed.success) {
    console.error("El listado de contenido devolvió un formato inesperado.");
    return { ok: false, error: MENSAJE_ERROR_CARGA_CONTENIDO };
  }

  return { ok: true, publicaciones: parsed.data.map(normalizarPublicacion) };
}

/**
 * Lista los eventos de auditoría de las publicaciones indicadas, agrupados por
 * publicación. La consulta está acotada y nunca se expone fuera del panel.
 */
export async function listarHistorialContenidoAdmin(
  supabase: SupabaseClient,
  publicacionIds: readonly string[],
): Promise<ResultadoHistorialContenidoAdmin> {
  if (publicacionIds.length === 0) {
    return { ok: true, historial: {} };
  }

  let data: unknown;
  let error: unknown;

  try {
    const resultado = await supabase
      .from("contenido_eventos")
      .select(COLUMNAS_EVENTO_CONTENIDO_ADMIN)
      .in("publicacion_id", [...publicacionIds])
      .order("creado_en", { ascending: false })
      .order("id", { ascending: false })
      .limit(MAX_EVENTOS_CONTENIDO_ADMIN);
    data = resultado.data;
    error = resultado.error;
  } catch {
    console.error("Error inesperado al listar el historial de contenido.");
    return { ok: false, error: MENSAJE_ERROR_HISTORIAL_CONTENIDO };
  }

  if (error) {
    const code = (error as { code?: unknown }).code;
    console.error("Error al listar el historial de contenido.", {
      code: typeof code === "string" ? code : null,
    });
    return { ok: false, error: MENSAJE_ERROR_HISTORIAL_CONTENIDO };
  }

  const parsed = z.array(eventoContenidoAdminSchema).safeParse(data);
  if (!parsed.success) {
    console.error("El historial de contenido devolvió un formato inesperado.");
    return { ok: false, error: MENSAJE_ERROR_HISTORIAL_CONTENIDO };
  }

  const historial: Record<string, EventoContenidoAdmin[]> = {};
  for (const evento of parsed.data) {
    const lista = historial[evento.publicacion_id];
    if (lista) {
      lista.push(evento);
    } else {
      historial[evento.publicacion_id] = [evento];
    }
  }

  return { ok: true, historial };
}

/**
 * Describe brevemente el detalle mínimo de auditoría sin exponer datos
 * sensibles. Los campos desconocidos se omiten.
 */
export function formatearDetalleEventoContenido(evento: EventoContenidoAdmin): string | null {
  const partes: string[] = [];
  const detalle = evento.detalle;

  if (detalle.campos && detalle.campos.length > 0) {
    const etiquetas = detalle.campos.map((campo) => ETIQUETAS_CAMPO_CONTENIDO[campo] ?? campo);
    partes.push(`Campos: ${etiquetas.join(", ")}`);
  }

  if (typeof detalle.tipo === "string" && detalle.tipo in ETIQUETAS_TIPO_CONTENIDO) {
    partes.push(
      `Tipo: ${ETIQUETAS_TIPO_CONTENIDO[detalle.tipo as keyof typeof ETIQUETAS_TIPO_CONTENIDO]}`,
    );
  }

  if (detalle.publicado_hasta) {
    partes.push("Incluye fecha de finalización");
  }

  return partes.length > 0 ? partes.join(" · ") : null;
}
