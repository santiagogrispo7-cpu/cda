import type { EstadoCuota } from "@/types/cuotas";
import { PERIODO_MENSUAL_PATTERN } from "@/lib/validation/periodos";

export type DatosCalculoEstadoCuota = {
  importeCentavos: number;
  pagadoCentavos: number;
  fechaGraciaHasta: string;
  fechaReferencia: string;
};

/**
 * Regla de estado de una cuota, equivalente a
 * `private.calcular_estado_cuota` de la migración I:
 * - pagada: lo pagado cubre el importe;
 * - parcial: hay algún pago pero no cubre el importe (incluso si venció);
 * - vencida: sin pagos y la fecha de referencia supera la gracia (día 15);
 * - pendiente: sin pagos y todavía dentro del plazo de gracia.
 */
export function calcularEstadoCuota(datos: DatosCalculoEstadoCuota): EstadoCuota {
  const { importeCentavos, pagadoCentavos, fechaGraciaHasta, fechaReferencia } = datos;

  if (
    !Number.isSafeInteger(importeCentavos) ||
    importeCentavos <= 0 ||
    !Number.isSafeInteger(pagadoCentavos) ||
    pagadoCentavos < 0
  ) {
    throw new RangeError("Los importes de la cuota deben ser centavos enteros válidos.");
  }

  if (pagadoCentavos >= importeCentavos) {
    return "pagada";
  }

  if (pagadoCentavos > 0) {
    return "parcial";
  }

  if (fechaReferencia > fechaGraciaHasta) {
    return "vencida";
  }

  return "pendiente";
}

export function calcularSaldoCuota(importeCentavos: number, pagadoCentavos: number): number {
  if (
    !Number.isSafeInteger(importeCentavos) ||
    importeCentavos <= 0 ||
    !Number.isSafeInteger(pagadoCentavos) ||
    pagadoCentavos < 0
  ) {
    throw new RangeError("Los importes de la cuota deben ser centavos enteros válidos.");
  }

  return Math.max(importeCentavos - pagadoCentavos, 0);
}

export type FechasCuota = {
  fechaVencimiento: string;
  fechaGraciaHasta: string;
};

/**
 * El vencimiento es el día 10 y la gracia llega hasta el día 15 inclusive.
 * Devuelve `null` si el período no tiene formato `YYYY-MM`.
 */
export function calcularFechasCuota(periodo: string): FechasCuota | null {
  if (!PERIODO_MENSUAL_PATTERN.test(periodo)) return null;

  return {
    fechaVencimiento: `${periodo}-10`,
    fechaGraciaHasta: `${periodo}-15`,
  };
}
