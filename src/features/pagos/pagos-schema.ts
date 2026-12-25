import { z } from "zod";
import { fechaActualClubISO } from "@/lib/formatting/fecha";
import { esFechaCalendarioValida } from "@/lib/validation/fechas";
import { idUuidSchema } from "@/lib/validation/identificadores";
import { importeMonetarioInputSchema } from "@/lib/validation/montos";

export const MAX_APLICACIONES_PAGO = 200;
export const MAX_OBSERVACIONES_PAGO = 500;
export const MAX_MOTIVO_ANULACION = 300;

export const MENSAJE_FECHA_PAGO_OBLIGATORIA = "La fecha de pago es obligatoria.";
export const MENSAJE_FECHA_PAGO_INVALIDA = "La fecha de pago es inválida.";
export const MENSAJE_FECHA_PAGO_FUTURA = "La fecha de pago no puede ser futura.";
export const MENSAJE_OBSERVACIONES_INVALIDAS = "Las observaciones son inválidas.";
export const MENSAJE_OBSERVACIONES_LARGO =
  "Las observaciones son demasiado largas (máximo 500 caracteres).";
export const MENSAJE_MOTIVO_OBLIGATORIO = "El motivo de anulación es obligatorio.";
export const MENSAJE_MOTIVO_LARGO =
  "El motivo de anulación es demasiado largo (máximo 300 caracteres).";
export const MENSAJE_CUOTA_REPETIDA = "Una cuota está repetida en las aplicaciones del pago.";
export const MENSAJE_APLICACIONES_OBLIGATORIAS = "Indicá al menos una cuota para aplicar el pago.";
export const MENSAJE_APLICACIONES_INVALIDAS = "Las aplicaciones del pago son inválidas.";
export const MENSAJE_APLICACIONES_MAXIMO =
  "No se pueden aplicar más de 200 cuotas en un mismo pago.";
export const MENSAJE_APLICACIONES_SUPERAN_PAGO =
  "Las aplicaciones no pueden superar el importe del pago.";

export const fechaPagoSchema = z
  .string({ error: MENSAJE_FECHA_PAGO_OBLIGATORIA })
  .trim()
  .min(1, MENSAJE_FECHA_PAGO_OBLIGATORIA)
  .superRefine((valor, ctx) => {
    if (!esFechaCalendarioValida(valor)) {
      ctx.addIssue({ code: "custom", message: MENSAJE_FECHA_PAGO_INVALIDA });
      return;
    }

    if (valor < "2000-01-01") {
      ctx.addIssue({ code: "custom", message: MENSAJE_FECHA_PAGO_INVALIDA });
      return;
    }

    if (valor > fechaActualClubISO()) {
      ctx.addIssue({ code: "custom", message: MENSAJE_FECHA_PAGO_FUTURA });
    }
  });

export const observacionesPagoSchema = z
  .string({ error: MENSAJE_OBSERVACIONES_INVALIDAS })
  .trim()
  .max(MAX_OBSERVACIONES_PAGO, MENSAJE_OBSERVACIONES_LARGO)
  .nullable()
  .optional()
  .transform((valor) => (valor && valor.length > 0 ? valor : null));

export const motivoAnulacionSchema = z
  .string({ error: MENSAJE_MOTIVO_OBLIGATORIO })
  .trim()
  .min(1, MENSAJE_MOTIVO_OBLIGATORIO)
  .max(MAX_MOTIVO_ANULACION, MENSAJE_MOTIVO_LARGO);

export const aplicacionPagoInputSchema = z
  .object({
    cuotaId: idUuidSchema,
    importe: importeMonetarioInputSchema,
  })
  .strict();

export type AplicacionPagoInput = z.output<typeof aplicacionPagoInputSchema>;

const aplicacionesPagoSchema = z
  .array(aplicacionPagoInputSchema, { error: MENSAJE_APLICACIONES_INVALIDAS })
  .max(MAX_APLICACIONES_PAGO, MENSAJE_APLICACIONES_MAXIMO);

function agregarErroresDeCuotasRepetidas(
  aplicaciones: readonly AplicacionPagoInput[],
  ctx: z.RefinementCtx,
) {
  const vistas = new Set<string>();

  aplicaciones.forEach((aplicacion, indice) => {
    if (vistas.has(aplicacion.cuotaId)) {
      ctx.addIssue({
        code: "custom",
        path: ["aplicaciones", indice, "cuotaId"],
        message: MENSAJE_CUOTA_REPETIDA,
      });
    }
    vistas.add(aplicacion.cuotaId);
  });
}

export const registrarPagoSchema = z
  .object({
    socioId: idUuidSchema,
    importe: importeMonetarioInputSchema,
    fechaPago: fechaPagoSchema,
    observaciones: observacionesPagoSchema,
    aplicaciones: aplicacionesPagoSchema.default([]),
  })
  .strict()
  .superRefine((datos, ctx) => {
    agregarErroresDeCuotasRepetidas(datos.aplicaciones, ctx);

    const totalAplicado = datos.aplicaciones.reduce(
      (total, aplicacion) => total + aplicacion.importe,
      0,
    );

    if (totalAplicado > datos.importe) {
      ctx.addIssue({
        code: "custom",
        path: ["aplicaciones"],
        message: MENSAJE_APLICACIONES_SUPERAN_PAGO,
      });
    }
  });

export const aplicarPagoSchema = z
  .object({
    pagoId: idUuidSchema,
    aplicaciones: z.preprocess(
      (valor) => (valor === undefined ? [] : valor),
      aplicacionesPagoSchema.min(1, MENSAJE_APLICACIONES_OBLIGATORIAS),
    ),
  })
  .strict()
  .superRefine((datos, ctx) => {
    agregarErroresDeCuotasRepetidas(datos.aplicaciones, ctx);
  });

export const anularPagoSchema = z
  .object({
    pagoId: idUuidSchema,
    motivo: motivoAnulacionSchema,
  })
  .strict();

export type RegistrarPagoData = z.output<typeof registrarPagoSchema>;
export type AplicarPagoData = z.output<typeof aplicarPagoSchema>;
export type AnularPagoData = z.output<typeof anularPagoSchema>;
