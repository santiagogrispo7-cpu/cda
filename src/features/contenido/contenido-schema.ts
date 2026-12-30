import { z } from "zod";
import { fechaHoraLocalClubAIso } from "@/lib/formatting/fecha";
import { esFechaCalendarioValida } from "@/lib/validation/fechas";
import { idUuidSchema } from "@/lib/validation/identificadores";
import { TIPOS_CONTENIDO, type TipoContenido } from "@/types/contenido";

export const MAX_TITULO_CONTENIDO = 200;
export const MAX_RESUMEN_CONTENIDO = 500;
export const MAX_CUERPO_CONTENIDO = 10000;
export const MAX_LUGAR_CONTENIDO = 200;
export const MAX_ENLACE_CONTENIDO = 500;

export const MENSAJE_ERROR_GENERAL_CONTENIDO =
  "No se pudo completar la operación de contenido. Intentá nuevamente en unos minutos.";

export const MENSAJES_CONTENIDO = Object.freeze({
  tipoInvalido: "El tipo de contenido es inválido.",
  tituloObligatorio: "El título es obligatorio.",
  tituloLargo: "El título admite hasta 200 caracteres.",
  resumenObligatorio: "El resumen es obligatorio.",
  resumenLargo: "El resumen admite hasta 500 caracteres.",
  cuerpoObligatorio: "El cuerpo es obligatorio.",
  cuerpoLargo: "El cuerpo admite hasta 10000 caracteres.",
  lugarLargo: "El lugar admite hasta 200 caracteres.",
  enlaceLargo: "El enlace externo admite hasta 500 caracteres.",
  enlaceInvalido: "El enlace externo debe ser una URL válida (http o https).",
  fechaEventoObligatoria: "La fecha del evento es obligatoria.",
  fechaEventoInvalida: "La fecha del evento es inválida.",
  horaEventoInvalida: "La hora del evento es inválida.",
  fechaSoloEventos: "La fecha del evento solo aplica a eventos y fiestas.",
  horaSoloEventos: "La hora del evento solo aplica a eventos y fiestas.",
  lugarSoloEventos: "El lugar solo aplica a eventos y fiestas.",
  enlaceSoloPublicidades: "El enlace externo solo aplica a publicidades.",
  finalizacionInvalida: "La fecha de finalización no es válida.",
  revisarDatos: "Revisá los datos de la publicación.",
});

const HORA_EVENTO_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const ENLACE_EXTERNO_PATTERN = /^https?:\/\/\S+$/i;

const tituloSchema = z
  .string({ error: MENSAJES_CONTENIDO.tituloObligatorio })
  .trim()
  .min(1, MENSAJES_CONTENIDO.tituloObligatorio)
  .max(MAX_TITULO_CONTENIDO, MENSAJES_CONTENIDO.tituloLargo);

const resumenSchema = z
  .string({ error: MENSAJES_CONTENIDO.resumenObligatorio })
  .trim()
  .min(1, MENSAJES_CONTENIDO.resumenObligatorio)
  .max(MAX_RESUMEN_CONTENIDO, MENSAJES_CONTENIDO.resumenLargo);

const cuerpoSchema = z
  .string({ error: MENSAJES_CONTENIDO.cuerpoObligatorio })
  .trim()
  .min(1, MENSAJES_CONTENIDO.cuerpoObligatorio)
  .max(MAX_CUERPO_CONTENIDO, MENSAJES_CONTENIDO.cuerpoLargo);

const fechaEventoFieldSchema = z
  .string({ error: MENSAJES_CONTENIDO.fechaEventoInvalida })
  .trim()
  .nullable()
  .optional();

const horaEventoFieldSchema = z
  .string({ error: MENSAJES_CONTENIDO.horaEventoInvalida })
  .trim()
  .nullable()
  .optional();

const lugarFieldSchema = z
  .string({ error: MENSAJES_CONTENIDO.lugarLargo })
  .trim()
  .max(MAX_LUGAR_CONTENIDO, MENSAJES_CONTENIDO.lugarLargo)
  .nullable()
  .optional();

const enlaceExternoFieldSchema = z
  .string({ error: MENSAJES_CONTENIDO.enlaceLargo })
  .trim()
  .max(MAX_ENLACE_CONTENIDO, MENSAJES_CONTENIDO.enlaceLargo)
  .nullable()
  .optional();

export const tipoContenidoFormularioSchema = z.enum(TIPOS_CONTENIDO, {
  error: MENSAJES_CONTENIDO.tipoInvalido,
});

const camposContenido = {
  tipo: tipoContenidoFormularioSchema,
  titulo: tituloSchema,
  resumen: resumenSchema,
  cuerpo: cuerpoSchema,
  fecha_evento: fechaEventoFieldSchema,
  hora_evento: horaEventoFieldSchema,
  lugar: lugarFieldSchema,
  enlace_externo: enlaceExternoFieldSchema,
};

type DatosContenidoValidables = {
  tipo: TipoContenido;
  fecha_evento?: string | null;
  hora_evento?: string | null;
  lugar?: string | null;
  enlace_externo?: string | null;
};

function textoLimpiar(valor: string | null | undefined): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim();
  return limpio === "" ? null : limpio;
}

function validarReglasContenido(datos: DatosContenidoValidables, ctx: z.RefinementCtx) {
  const fecha = textoLimpiar(datos.fecha_evento);
  const hora = textoLimpiar(datos.hora_evento);
  const lugar = textoLimpiar(datos.lugar);
  const enlace = textoLimpiar(datos.enlace_externo);
  const esEvento = datos.tipo === "evento" || datos.tipo === "fiesta";

  if (esEvento) {
    if (!fecha) {
      ctx.addIssue({
        code: "custom",
        path: ["fecha_evento"],
        message: MENSAJES_CONTENIDO.fechaEventoObligatoria,
      });
    } else if (!esFechaCalendarioValida(fecha)) {
      ctx.addIssue({
        code: "custom",
        path: ["fecha_evento"],
        message: MENSAJES_CONTENIDO.fechaEventoInvalida,
      });
    }

    if (hora && !HORA_EVENTO_PATTERN.test(hora)) {
      ctx.addIssue({
        code: "custom",
        path: ["hora_evento"],
        message: MENSAJES_CONTENIDO.horaEventoInvalida,
      });
    }

    if (enlace) {
      ctx.addIssue({
        code: "custom",
        path: ["enlace_externo"],
        message: MENSAJES_CONTENIDO.enlaceSoloPublicidades,
      });
    }
    return;
  }

  if (datos.tipo === "publicidad") {
    if (fecha) {
      ctx.addIssue({
        code: "custom",
        path: ["fecha_evento"],
        message: MENSAJES_CONTENIDO.fechaSoloEventos,
      });
    }
    if (hora) {
      ctx.addIssue({
        code: "custom",
        path: ["hora_evento"],
        message: MENSAJES_CONTENIDO.horaSoloEventos,
      });
    }
    if (lugar) {
      ctx.addIssue({
        code: "custom",
        path: ["lugar"],
        message: MENSAJES_CONTENIDO.lugarSoloEventos,
      });
    }
    if (enlace && !ENLACE_EXTERNO_PATTERN.test(enlace)) {
      ctx.addIssue({
        code: "custom",
        path: ["enlace_externo"],
        message: MENSAJES_CONTENIDO.enlaceInvalido,
      });
    }
    return;
  }

  if (fecha) {
    ctx.addIssue({
      code: "custom",
      path: ["fecha_evento"],
      message: MENSAJES_CONTENIDO.fechaSoloEventos,
    });
  }
  if (hora) {
    ctx.addIssue({
      code: "custom",
      path: ["hora_evento"],
      message: MENSAJES_CONTENIDO.horaSoloEventos,
    });
  }
  if (lugar) {
    ctx.addIssue({
      code: "custom",
      path: ["lugar"],
      message: MENSAJES_CONTENIDO.lugarSoloEventos,
    });
  }
  if (enlace) {
    ctx.addIssue({
      code: "custom",
      path: ["enlace_externo"],
      message: MENSAJES_CONTENIDO.enlaceSoloPublicidades,
    });
  }
}

export const contenidoInputSchema = z
  .object(camposContenido)
  .strict()
  .superRefine(validarReglasContenido);

export const fechaHoraFinalizacionSchema = z
  .string({ error: MENSAJES_CONTENIDO.finalizacionInvalida })
  .trim()
  .superRefine((valor, ctx) => {
    if (valor === "") return;
    if (!fechaHoraLocalClubAIso(valor)) {
      ctx.addIssue({
        code: "custom",
        message: MENSAJES_CONTENIDO.finalizacionInvalida,
      });
    }
  });

export const actualizarContenidoSchema = z
  .object({
    id: idUuidSchema,
    ...camposContenido,
    publicado_hasta: fechaHoraFinalizacionSchema.optional(),
  })
  .strict()
  .superRefine(validarReglasContenido);

export const publicarContenidoSchema = z
  .object({
    id: idUuidSchema,
    publicado_hasta: fechaHoraFinalizacionSchema.optional(),
  })
  .strict();

export const despublicarContenidoSchema = z
  .object({
    id: idUuidSchema,
  })
  .strict();

export type ContenidoInput = z.output<typeof contenidoInputSchema>;
export type ActualizarContenidoInput = z.output<typeof actualizarContenidoSchema>;
export type PublicarContenidoInput = z.output<typeof publicarContenidoSchema>;
export type DespublicarContenidoInput = z.output<typeof despublicarContenidoSchema>;

export type CampoContenidoFormulario =
  | "id"
  | "tipo"
  | "titulo"
  | "resumen"
  | "cuerpo"
  | "fecha_evento"
  | "hora_evento"
  | "lugar"
  | "enlace_externo"
  | "publicado_hasta";

/**
 * Convierte los datos validados del formulario al objeto JSON que esperan las
 * RPC de contenido. Los campos opcionales vacíos se envían como `null` y los
 * campos de otros tipos no se incluyen.
 */
export function crearPayloadContenido(datos: ContenidoInput): Record<string, string | null> {
  const payload: Record<string, string | null> = {
    tipo: datos.tipo,
    titulo: datos.titulo,
    resumen: datos.resumen,
    cuerpo: datos.cuerpo,
    fecha_evento: null,
    hora_evento: null,
    lugar: null,
    enlace_externo: null,
  };

  if (datos.tipo === "evento" || datos.tipo === "fiesta") {
    payload.fecha_evento = textoLimpiar(datos.fecha_evento);
    payload.hora_evento = textoLimpiar(datos.hora_evento);
    payload.lugar = textoLimpiar(datos.lugar);
  } else if (datos.tipo === "publicidad") {
    payload.enlace_externo = textoLimpiar(datos.enlace_externo);
  }

  return payload;
}

/** Convierte el valor local de finalización a ISO UTC o `null` si se vacía. */
export function convertirPublicadoHastaLocal(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const limpio = valor.trim();
  if (limpio === "") return null;
  return fechaHoraLocalClubAIso(limpio);
}
