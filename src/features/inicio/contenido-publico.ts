import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  COLUMNAS_PUBLICACION_PUBLICA,
  publicacionPublicaFilaSchema,
  type PublicacionPublicaFila,
} from "@/types/contenido";

type PublicacionPublicaBase = {
  id: string;
  titulo: string;
  resumen: string;
  cuerpo: string;
  /** Fecha de publicación en formato ISO UTC. */
  fecha: string;
};

export type NoticiaPublica = PublicacionPublicaBase;

export type EventoPublico = PublicacionPublicaBase & {
  hora: string | null;
  lugar: string | null;
};

export type FiestaPublica = EventoPublico;

export type NovedadPublica = PublicacionPublicaBase;

export type PublicidadPublica = PublicacionPublicaBase & {
  enlace: string | null;
};

export type ContenidoPublico = {
  noticias: readonly NoticiaPublica[];
  eventos: readonly EventoPublico[];
  fiestas: readonly FiestaPublica[];
  novedades: readonly NovedadPublica[];
  publicidades: readonly PublicidadPublica[];
};

export type ResultadoContenidoPublico = { ok: true; contenido: ContenidoPublico } | { ok: false };

export const CONTENIDO_PUBLICO_VACIO: ContenidoPublico = Object.freeze({
  noticias: Object.freeze([]),
  eventos: Object.freeze([]),
  fiestas: Object.freeze([]),
  novedades: Object.freeze([]),
  publicidades: Object.freeze([]),
});

const MAX_PUBLICACIONES_PUBLICAS = 200;

/**
 * Devuelve un enlace externo seguro para publicidades o contenidos del club.
 * Solo acepta URLs absolutas `http`/`https`; cualquier otro esquema se descarta.
 */
export function obtenerEnlaceSeguro(valor: string | null | undefined): string | null {
  if (!valor) return null;

  const texto = valor.trim();
  if (!texto) return null;

  try {
    const url = new URL(texto);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

function normalizarHora(valor: string | null): string | null {
  if (!valor) return null;
  return valor.length >= 5 ? valor.slice(0, 5) : valor;
}

function compararTextoAscendente(a: string, b: string): number {
  return a.localeCompare(b);
}

function compararPorFechaDescendente(
  a: { fecha: string; id: string },
  b: { fecha: string; id: string },
): number {
  const porFecha = b.fecha.localeCompare(a.fecha);
  return porFecha !== 0 ? porFecha : a.id.localeCompare(b.id);
}

function compararActividadesAscendente(
  a: { fecha: string; hora: string | null; id: string },
  b: { fecha: string; hora: string | null; id: string },
): number {
  const porFecha = compararTextoAscendente(a.fecha, b.fecha);
  if (porFecha !== 0) return porFecha;

  if (a.hora !== b.hora) {
    if (a.hora === null) return 1;
    if (b.hora === null) return -1;
    return compararTextoAscendente(a.hora, b.hora);
  }

  return a.id.localeCompare(b.id);
}

/**
 * Agrupa las filas públicas de la vista `contenido_publico` en las colecciones
 * que consume la portada. Las actividades se ordenan por fecha y hora; el
 * resto por fecha de publicación descendente.
 */
export function agruparPublicacionesPublicas(
  filas: readonly PublicacionPublicaFila[],
): ContenidoPublico {
  const noticias: NoticiaPublica[] = [];
  const eventos: EventoPublico[] = [];
  const fiestas: FiestaPublica[] = [];
  const novedades: NovedadPublica[] = [];
  const publicidades: PublicidadPublica[] = [];

  for (const fila of filas) {
    const base: PublicacionPublicaBase = {
      id: fila.id,
      titulo: fila.titulo,
      resumen: fila.resumen,
      cuerpo: fila.cuerpo,
      fecha: fila.publicado_en,
    };

    switch (fila.tipo) {
      case "noticia":
        noticias.push(base);
        break;
      case "evento":
        eventos.push({
          ...base,
          fecha: fila.fecha_evento ?? fila.publicado_en,
          hora: normalizarHora(fila.hora_evento),
          lugar: fila.lugar,
        });
        break;
      case "fiesta":
        fiestas.push({
          ...base,
          fecha: fila.fecha_evento ?? fila.publicado_en,
          hora: normalizarHora(fila.hora_evento),
          lugar: fila.lugar,
        });
        break;
      case "novedad":
        novedades.push(base);
        break;
      case "publicidad":
        publicidades.push({ ...base, enlace: fila.enlace_externo });
        break;
    }
  }

  noticias.sort(compararPorFechaDescendente);
  novedades.sort(compararPorFechaDescendente);
  publicidades.sort(compararPorFechaDescendente);
  eventos.sort(compararActividadesAscendente);
  fiestas.sort(compararActividadesAscendente);

  return { noticias, eventos, fiestas, novedades, publicidades };
}

function codigoErrorSeguro(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

/**
 * Punto único de lectura del contenido público de la portada institucional.
 *
 * Lee la vista `public.contenido_publico`, que ya filtra publicaciones
 * vigentes y solo expone columnas públicas, y valida la respuesta antes de
 * entregarla a la UI. Ante un error devuelve un resultado fallido para que la
 * portada muestre un aviso honesto sin inventar contenido.
 */
export async function obtenerContenidoPublico(): Promise<ResultadoContenidoPublico> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("contenido_publico")
      .select(COLUMNAS_PUBLICACION_PUBLICA)
      .limit(MAX_PUBLICACIONES_PUBLICAS);

    if (error) {
      console.error("Error al cargar el contenido público.", {
        code: codigoErrorSeguro(error),
      });
      return { ok: false };
    }

    const parsed = z.array(publicacionPublicaFilaSchema).safeParse(data);
    if (!parsed.success) {
      console.error("El contenido público devolvió un formato inesperado.");
      return { ok: false };
    }

    return { ok: true, contenido: agruparPublicacionesPublicas(parsed.data) };
  } catch {
    console.error("Error inesperado al cargar el contenido público.");
    return { ok: false };
  }
}
