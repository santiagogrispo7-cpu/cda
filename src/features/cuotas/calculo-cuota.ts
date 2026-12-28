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
 * `private.calcular_estado_cuota` de la migración J (simplificada a 3 estados):
 * - pagada: lo pagado cubre el importe (aunque haya vencido);
 * - vencida: tiene saldo pendiente Y la fecha de referencia supera la gracia (día 16+);
 * - pendiente: tiene saldo pendiente Y la fecha de referencia está dentro del período de gracia (hasta día 15 inclusive).
 * 
 * Importante: una cuota parcialmente pagada también debe pasar a `vencida` cuando termina
 * el período de gracia. El hecho de haber recibido un pago parcial no impide que venza.
 * 
 * La regla de tres estados es:
 * 1. Si pagado >= importe → `pagada` (siempre, aunque la cuota haya vencido)
 * 2. Si pagado < importe Y saldo > 0 Y fecha_ref <= gracia_hasta → `pendiente`
 *    (antes se clasificaba como "parcial" si hubo pagos, ahora es "pendiente" operativamente)
 * 3. Si pagado < importe Y saldo > 0 Y fecha_ref > gracia_hasta → `vencida`
 *    (antes era "parcial" + vencida; ahora es directamente "vencida")
 * 4. Si pagado = 0 Y fecha_ref <= gracia_hasta → `pendiente`
 * 5. Si pagado = 0 Y fecha_ref > gracia_hasta → `vencida`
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

  // 1. Si el pagado cubre o supera el importe, la cuota está pagada
  if (pagadoCentavos >= importeCentavos) {
    return "pagada";
  }

  // 2. Si hay pago parcial pero no cubre el importe, verificar la fecha de gracia
  if (pagadoCentavos > 0) {
    if (fechaReferencia > fechaGraciaHasta) {
      return "vencida"; // Antes era "parcial"; ahora "vencida" cuando venció la gracia
    }
    // Aún dentro de la gracia → pendiente operativamente
    return "pendiente";
  }

  // 3. Sin pagos (pagado = 0)
  if (fechaReferencia > fechaGraciaHasta) {
    return "vencida";
  }

  // 4. Sin pagos y dentro de la gracia → pendiente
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
