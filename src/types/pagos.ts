import { z } from "zod";
import { idRegistroSchema } from "@/lib/validation/identificadores";
import { fechaISOOutputSchema } from "@/lib/validation/fechas";
import { importeDecimalSchema, importeDecimalTablaSchema } from "@/lib/validation/montos";
import { cuotaSaldoSchema, resumenSaldosSocioSchema } from "./cuotas";

export const ESTADOS_PAGO = ["activo", "anulado"] as const;

export const estadoPagoSchema = z.enum(ESTADOS_PAGO);

export type EstadoPago = z.infer<typeof estadoPagoSchema>;

export const aplicacionPagoSchema = z.object({
  id: idRegistroSchema,
  pago_id: z.string().min(1),
  cuota_id: z.string().min(1),
  importe: importeDecimalTablaSchema,
  aplicado_por: z.string().min(1),
  creado_en: z.string(),
  revertida_en: z.string().nullable(),
  revertida_por: z.string().nullable(),
  motivo_reversion: z.string().nullable(),
});

export type AplicacionPago = z.infer<typeof aplicacionPagoSchema>;

export const pagoResumenSchema = z.object({
  id: z.string().min(1),
  importe: importeDecimalSchema,
  fecha_pago: fechaISOOutputSchema,
  observaciones: z.string().nullable(),
  registrado_por: z.string().min(1),
  creado_en: z.string(),
  estado: estadoPagoSchema,
  anulado_en: z.string().nullable(),
  anulado_por: z.string().nullable(),
  motivo_anulacion: z.string().nullable(),
  importe_aplicado: importeDecimalSchema,
  saldo_disponible: importeDecimalSchema,
});

export type PagoResumen = z.infer<typeof pagoResumenSchema>;

export const pagoSchema = pagoResumenSchema.extend({
  socio_id: z.string().min(1),
  aplicaciones: z.array(aplicacionPagoSchema),
});

export type Pago = z.infer<typeof pagoSchema>;

export const saldosSocioSchema = z.object({
  socio_id: z.string().min(1),
  fecha_referencia: fechaISOOutputSchema,
  resumen: resumenSaldosSocioSchema,
  cuotas: z.array(cuotaSaldoSchema),
  pagos: z.array(pagoResumenSchema),
  aplicaciones: z.array(aplicacionPagoSchema),
});

export type SaldosSocio = z.infer<typeof saldosSocioSchema>;
