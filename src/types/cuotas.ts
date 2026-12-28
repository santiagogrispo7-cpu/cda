import { z } from "zod";
import { idRegistroSchema } from "@/lib/validation/identificadores";
import { fechaISOOutputSchema } from "@/lib/validation/fechas";
import { importeDecimalSchema, importeDecimalTablaSchema } from "@/lib/validation/montos";
import { periodoSchema } from "@/lib/validation/periodos";

export const ESTADOS_CUOTA = ["pagada", "vencida", "pendiente"] as const;

export const estadoCuotaSchema = z.enum(ESTADOS_CUOTA);

export type EstadoCuota = z.infer<typeof estadoCuotaSchema>;

export const TIPOS_EVENTO_CUOTAS_PAGOS = [
  "configuracion_importe_actualizada",
  "cuota_generada",
  "cuota_vencida",
  "pago_registrado",
  "pago_aplicado",
  "pago_anulado",
  "aplicacion_revertida",
] as const;

export const tipoEventoCuotasPagosSchema = z.enum(TIPOS_EVENTO_CUOTAS_PAGOS);

export type TipoEventoCuotasPagos = z.infer<typeof tipoEventoCuotasPagosSchema>;

export const actorTipoEventoCuotasPagosSchema = z.enum(["admin", "sistema"]);

export type ActorTipoEventoCuotasPagos = z.infer<typeof actorTipoEventoCuotasPagosSchema>;

export const cuotaSchema = z.object({
  id: z.string().min(1),
  socio_id: z.string().min(1),
  periodo: periodoSchema,
  importe: importeDecimalTablaSchema,
  fecha_vencimiento: fechaISOOutputSchema,
  fecha_gracia_hasta: fechaISOOutputSchema,
  estado: estadoCuotaSchema,
  creada_en: z.string(),
  actualizada_en: z.string(),
});

export type Cuota = z.infer<typeof cuotaSchema>;

export const cuotaSaldoSchema = z.object({
  id: z.string().min(1),
  periodo: periodoSchema,
  importe: importeDecimalSchema,
  pagado: importeDecimalSchema,
  saldo: importeDecimalSchema,
  fecha_vencimiento: fechaISOOutputSchema,
  fecha_gracia_hasta: fechaISOOutputSchema,
  estado: estadoCuotaSchema,
});

export type CuotaSaldo = z.infer<typeof cuotaSaldoSchema>;

export const resumenSaldosSocioSchema = z.object({
  total_cuotas: importeDecimalSchema,
  total_pagado: importeDecimalSchema,
  saldo_pendiente: importeDecimalSchema,
  cuotas_impagas: z.number().int().nonnegative(),
});

export type ResumenSaldosSocio = z.infer<typeof resumenSaldosSocioSchema>;

export const configuracionCuotaSchema = z.object({
  importe_mensual: importeDecimalSchema,
  actualizado_en: z.string(),
});

export type ConfiguracionCuota = z.infer<typeof configuracionCuotaSchema>;

export const generacionCuotasSchema = z.object({
  periodo: periodoSchema,
  importe_mensual: importeDecimalSchema,
  fecha_vencimiento: fechaISOOutputSchema,
  fecha_gracia_hasta: fechaISOOutputSchema,
  socios_activos: z.number().int().nonnegative(),
  generadas: z.number().int().nonnegative(),
  existentes: z.number().int().nonnegative(),
});

export type GeneracionCuotas = z.infer<typeof generacionCuotasSchema>;

export const actualizacionVencidasSchema = z.object({
  fecha_referencia: fechaISOOutputSchema,
  actualizadas: z.number().int().nonnegative(),
});

export type ActualizacionVencidas = z.infer<typeof actualizacionVencidasSchema>;

export const eventoCuotasPagosSchema = z.object({
  id: idRegistroSchema,
  socio_id: z.string().nullable(),
  cuota_id: z.string().nullable(),
  pago_id: z.string().nullable(),
  aplicacion_id: idRegistroSchema.nullable(),
  tipo_evento: tipoEventoCuotasPagosSchema,
  actor_user_id: z.string().nullable(),
  actor_tipo: actorTipoEventoCuotasPagosSchema,
  motivo: z.string().nullable(),
  detalle: z.record(z.string(), z.unknown()),
  creado_en: z.string(),
});

export type EventoCuotasPagos = z.infer<typeof eventoCuotasPagosSchema>;
