import { z } from "zod";
import { idUuidSchema } from "@/lib/validation/identificadores";

export const TIPOS_CONTENIDO = ["noticia", "evento", "fiesta", "novedad", "publicidad"] as const;
export const ESTADOS_CONTENIDO = ["borrador", "publicado"] as const;
export const ACCIONES_CONTENIDO = ["creado", "editado", "publicado", "despublicado"] as const;

export const tipoContenidoSchema = z.enum(
  ["noticia", "evento", "fiesta", "novedad", "publicidad"],
  {
    error: "El tipo de contenido es inválido.",
  },
);
export const estadoContenidoSchema = z.enum(["borrador", "publicado"]);
export const accionContenidoSchema = z.enum(["creado", "editado", "publicado", "despublicado"]);

export type TipoContenido = z.infer<typeof tipoContenidoSchema>;
export type EstadoContenido = z.infer<typeof estadoContenidoSchema>;
export type AccionContenido = z.infer<typeof accionContenidoSchema>;

export const ETIQUETAS_TIPO_CONTENIDO: Readonly<Record<TipoContenido, string>> = Object.freeze({
  noticia: "Noticia",
  evento: "Evento",
  fiesta: "Fiesta",
  novedad: "Novedad",
  publicidad: "Publicidad",
});

export const ETIQUETAS_ESTADO_CONTENIDO: Readonly<Record<EstadoContenido, string>> = Object.freeze({
  borrador: "Borrador",
  publicado: "Publicada",
});

export const ETIQUETAS_ACCION_CONTENIDO: Readonly<Record<AccionContenido, string>> = Object.freeze({
  creado: "Creación",
  editado: "Edición",
  publicado: "Publicación",
  despublicado: "Despublicación",
});

export const ETIQUETAS_CAMPO_CONTENIDO: Readonly<Record<string, string>> = Object.freeze({
  tipo: "Tipo",
  titulo: "Título",
  resumen: "Resumen",
  cuerpo: "Cuerpo",
  fecha_evento: "Fecha del evento",
  hora_evento: "Hora del evento",
  lugar: "Lugar",
  enlace_externo: "Enlace externo",
  publicado_hasta: "Fecha de finalización",
});

export const COLUMNAS_PUBLICACION_ADMIN = [
  "id",
  "tipo",
  "titulo",
  "resumen",
  "cuerpo",
  "estado",
  "publicado_en",
  "publicado_hasta",
  "fecha_evento",
  "hora_evento",
  "lugar",
  "enlace_externo",
  "creado_por",
  "creado_en",
  "actualizado_por",
  "actualizado_en",
].join(",");

export const publicacionAdminSchema = z.object({
  id: idUuidSchema,
  tipo: tipoContenidoSchema,
  titulo: z.string(),
  resumen: z.string(),
  cuerpo: z.string(),
  estado: estadoContenidoSchema,
  publicado_en: z.string().nullable(),
  publicado_hasta: z.string().nullable(),
  fecha_evento: z.string().nullable(),
  hora_evento: z.string().nullable(),
  lugar: z.string().nullable(),
  enlace_externo: z.string().nullable(),
  creado_por: idUuidSchema,
  creado_en: z.string(),
  actualizado_por: idUuidSchema,
  actualizado_en: z.string(),
});

export type PublicacionAdmin = z.infer<typeof publicacionAdminSchema>;

export const detalleEventoContenidoSchema = z
  .object({
    tipo: z.string().optional(),
    campos: z.array(z.string()).optional(),
    publicado_hasta: z.string().nullable().optional(),
  })
  .passthrough();

export type DetalleEventoContenido = z.infer<typeof detalleEventoContenidoSchema>;

export const eventoContenidoAdminSchema = z.object({
  id: z.union([z.number(), z.string()]).transform(String),
  publicacion_id: idUuidSchema,
  accion: accionContenidoSchema,
  actor_user_id: idUuidSchema,
  detalle: detalleEventoContenidoSchema,
  creado_en: z.string(),
});

export type EventoContenidoAdmin = z.infer<typeof eventoContenidoAdminSchema>;

export const COLUMNAS_EVENTO_CONTENIDO_ADMIN =
  "id,publicacion_id,accion,actor_user_id,detalle,creado_en";

export const publicacionPublicaFilaSchema = z.object({
  id: idUuidSchema,
  tipo: tipoContenidoSchema,
  titulo: z.string(),
  resumen: z.string(),
  cuerpo: z.string(),
  publicado_en: z.string(),
  fecha_evento: z.string().nullable(),
  hora_evento: z.string().nullable(),
  lugar: z.string().nullable(),
  enlace_externo: z.string().nullable(),
});

export type PublicacionPublicaFila = z.infer<typeof publicacionPublicaFilaSchema>;

export const COLUMNAS_PUBLICACION_PUBLICA =
  "id,tipo,titulo,resumen,cuerpo,publicado_en,fecha_evento,hora_evento,lugar,enlace_externo";
