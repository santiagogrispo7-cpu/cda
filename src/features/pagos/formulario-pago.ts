import { parsearImporteACentavos } from "@/lib/validation/montos";
import {
  MENSAJE_APLICACIONES_INVALIDAS,
  MENSAJE_APLICACIONES_OBLIGATORIAS,
  MENSAJE_APLICACIONES_SUPERAN_PAGO,
  anularPagoSchema,
  aplicarPagoSchema,
  registrarPagoSchema,
  type RegistrarPagoData,
} from "./pagos-schema";
import type { CuotaSaldo } from "@/types/cuotas";

export const CONFIRMACION_PAGO_OBLIGATORIA =
  "Tenés que confirmar explícitamente el registro del pago.";
export const CONFIRMACION_APLICACION_OBLIGATORIA =
  "Tenés que confirmar explícitamente la aplicación del pago.";
export const CONFIRMACION_ANULACION_OBLIGATORIA =
  "Tenés que confirmar explícitamente la anulación del pago.";

export const MENSAJE_MONTO_APLICACION_INVALIDO =
  "El importe a aplicar debe ser un número positivo con hasta dos decimales.";
export const MENSAJE_MONTO_APLICACION_CERO = "El importe a aplicar debe ser mayor a cero.";
export const MENSAJE_APLICACION_SUPERA_SALDO_CUOTA =
  "El importe a aplicar supera el saldo pendiente de la cuota.";
export const MENSAJE_SIN_APLICACIONES = MENSAJE_APLICACIONES_OBLIGATORIAS;

export type AplicacionFormulario = {
  cuotaId: string;
  importe: string;
};

export type ErrorAplicacion = {
  cuotaId: string;
  mensaje: string;
};

export type ResumenPagoFormulario = {
  importeRecibidoCentavos: number | null;
  aplicadoCentavos: number;
  remanenteCentavos: number;
  excedeImporte: boolean;
  erroresAplicaciones: ErrorAplicacion[];
};

export type ValidacionFormularioPago =
  | {
      ok: true;
      datos: RegistrarPagoData;
      resumen: ResumenPagoFormulario;
    }
  | {
      ok: false;
      fieldErrors: Partial<Record<"socioId" | "importe" | "fechaPago" | "observaciones" | "aplicaciones" | "confirmado", string>>;
      erroresAplicaciones: ErrorAplicacion[];
    };

function parsearImporteNoNegativo(valor: string): number | null {
  const limpio = valor.trim();
  if (limpio === "") return 0;

  const centavos = parsearImporteACentavos(limpio);
  if (centavos === null) return null;

  return centavos;
}

/** Devuelve solo las filas con un importe escrito (las vacías no se aplican). */
export function aplicacionesConImporte(
  aplicaciones: readonly AplicacionFormulario[],
): AplicacionFormulario[] {
  return aplicaciones.filter((aplicacion) => aplicacion.importe.trim() !== "");
}

/**
 * Valida las aplicaciones escritas por el usuario contra el saldo de cada
 * cuota y el total del pago recibido, usando centavos enteros.
 */
export function evaluarResumenPagoFormulario(
  importeRecibido: string,
  aplicaciones: readonly AplicacionFormulario[],
  cuotasPorId: ReadonlyMap<string, CuotaSaldo>,
): ResumenPagoFormulario {
  const importeRecibidoCentavos = parsearImporteACentavos(importeRecibido);
  const erroresAplicaciones: ErrorAplicacion[] = [];
  let aplicadoCentavos = 0;
  let hayAplicacionInvalida = false;

  const vistas = new Set<string>();

  for (const aplicacion of aplicaciones) {
    const valor = aplicacion.importe.trim();
    if (valor === "") continue;

    if (vistas.has(aplicacion.cuotaId)) {
      erroresAplicaciones.push({
        cuotaId: aplicacion.cuotaId,
        mensaje: "Una cuota está repetida en las aplicaciones del pago.",
      });
      hayAplicacionInvalida = true;
      continue;
    }
    vistas.add(aplicacion.cuotaId);

    const cuota = cuotasPorId.get(aplicacion.cuotaId);
    if (!cuota) {
      erroresAplicaciones.push({
        cuotaId: aplicacion.cuotaId,
        mensaje: "La cuota seleccionada es inválida.",
      });
      hayAplicacionInvalida = true;
      continue;
    }

    const centavos = parsearImporteACentavos(valor);
    if (centavos === null) {
      erroresAplicaciones.push({
        cuotaId: aplicacion.cuotaId,
        mensaje: MENSAJE_MONTO_APLICACION_INVALIDO,
      });
      hayAplicacionInvalida = true;
      continue;
    }

    if (centavos <= 0) {
      erroresAplicaciones.push({
        cuotaId: aplicacion.cuotaId,
        mensaje: MENSAJE_MONTO_APLICACION_CERO,
      });
      hayAplicacionInvalida = true;
      continue;
    }

    const saldoCuota = parsearImporteNoNegativo(cuota.saldo) ?? 0;
    if (centavos > saldoCuota) {
      erroresAplicaciones.push({
        cuotaId: aplicacion.cuotaId,
        mensaje: MENSAJE_APLICACION_SUPERA_SALDO_CUOTA,
      });
      hayAplicacionInvalida = true;
      continue;
    }

    aplicadoCentavos += centavos;
  }

  const importeValido =
    importeRecibidoCentavos !== null && importeRecibidoCentavos > 0 ? importeRecibidoCentavos : null;
  const excedeImporte =
    importeValido !== null && !hayAplicacionInvalida && aplicadoCentavos > importeValido;
  const remanenteCentavos = excedeImporte
    ? 0
    : Math.max((importeValido ?? 0) - aplicadoCentavos, 0);

  return {
    importeRecibidoCentavos: importeValido,
    aplicadoCentavos,
    remanenteCentavos,
    excedeImporte,
    erroresAplicaciones,
  };
}

/**
 * Valida el formulario completo de registro de pago antes de pasar a la
 * confirmación. Usa el esquema compartido para fecha, importe y observaciones.
 */
export function validarFormularioRegistroPago(input: {
  socioId: string;
  importe: string;
  fechaPago: string;
  observaciones: string;
  aplicaciones: readonly AplicacionFormulario[];
  cuotasPorId: ReadonlyMap<string, CuotaSaldo>;
}): ValidacionFormularioPago {
  const resumen = evaluarResumenPagoFormulario(
    input.importe,
    input.aplicaciones,
    input.cuotasPorId,
  );
  const aplicaciones = aplicacionesConImporte(input.aplicaciones).map((aplicacion) => ({
    cuotaId: aplicacion.cuotaId,
    importe: aplicacion.importe.trim(),
  }));

  const parsed = registrarPagoSchema.safeParse({
    socioId: input.socioId,
    importe: input.importe,
    fechaPago: input.fechaPago,
    observaciones: input.observaciones,
    aplicaciones,
  });

  const fieldErrors: Partial<
    Record<"socioId" | "importe" | "fechaPago" | "observaciones" | "aplicaciones" | "confirmado", string>
  > = {};

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const campo = issue.path[0];
      if (
        typeof campo === "string" &&
        !(campo in fieldErrors) &&
        (campo === "socioId" ||
          campo === "importe" ||
          campo === "fechaPago" ||
          campo === "observaciones" ||
          campo === "aplicaciones")
      ) {
        fieldErrors[campo] = issue.message;
      }
    }
  }

  if (resumen.erroresAplicaciones.length > 0 && !fieldErrors.aplicaciones) {
    fieldErrors.aplicaciones = MENSAJE_APLICACIONES_INVALIDAS;
  }

  if (resumen.excedeImporte && !fieldErrors.aplicaciones) {
    fieldErrors.aplicaciones = MENSAJE_APLICACIONES_SUPERAN_PAGO;
  }

  if (Object.keys(fieldErrors).length > 0 || !parsed.success) {
    return { ok: false, fieldErrors, erroresAplicaciones: resumen.erroresAplicaciones };
  }

  return { ok: true, datos: parsed.data, resumen };
}

export type ValidacionAplicacionPago =
  | {
      ok: true;
      aplicaciones: Array<{ cuotaId: string; importe: string }>;
      totalCentavos: number;
      restanteCentavos: number;
    }
  | {
      ok: false;
      mensaje: string;
      erroresAplicaciones: ErrorAplicacion[];
    };

/**
 * Valida la distribución del saldo disponible de un pago existente entre una
 * o varias cuotas con saldo pendiente.
 */
export function validarAplicacionPagoExistente(input: {
  pagoId: string;
  saldoDisponible: string;
  aplicaciones: readonly AplicacionFormulario[];
  cuotasPorId: ReadonlyMap<string, CuotaSaldo>;
}): ValidacionAplicacionPago {
  const resumen = evaluarResumenPagoFormulario(
    input.saldoDisponible,
    input.aplicaciones,
    input.cuotasPorId,
  );
  const seleccionadas = aplicacionesConImporte(input.aplicaciones).map((aplicacion) => ({
    cuotaId: aplicacion.cuotaId,
    importe: aplicacion.importe.trim(),
  }));

  if (seleccionadas.length === 0) {
    return {
      ok: false,
      mensaje: MENSAJE_APLICACIONES_OBLIGATORIAS,
      erroresAplicaciones: [],
    };
  }

  if (resumen.erroresAplicaciones.length > 0) {
    return {
      ok: false,
      mensaje: resumen.erroresAplicaciones[0]?.mensaje ?? MENSAJE_APLICACIONES_INVALIDAS,
      erroresAplicaciones: resumen.erroresAplicaciones,
    };
  }

  const parsed = aplicarPagoSchema.safeParse({
    pagoId: input.pagoId,
    aplicaciones: seleccionadas,
  });

  if (!parsed.success) {
    return {
      ok: false,
      mensaje: parsed.error.issues[0]?.message ?? MENSAJE_APLICACIONES_INVALIDAS,
      erroresAplicaciones: [],
    };
  }

  const saldoCentavos = parsearImporteACentavos(input.saldoDisponible) ?? 0;
  if (resumen.aplicadoCentavos > saldoCentavos) {
    return {
      ok: false,
      mensaje: "Las aplicaciones superan el saldo disponible del pago.",
      erroresAplicaciones: [],
    };
  }

  return {
    ok: true,
    aplicaciones: seleccionadas,
    totalCentavos: resumen.aplicadoCentavos,
    restanteCentavos: Math.max(saldoCentavos - resumen.aplicadoCentavos, 0),
  };
}

export type ValidacionAnulacionPago =
  | { ok: true }
  | { ok: false; fieldErrors: { motivo?: string; confirmado?: string } };

export function validarFormularioAnulacionPago(input: {
  pagoId: string;
  motivo: string;
  confirmado: boolean;
}): ValidacionAnulacionPago {
  const fieldErrors: { motivo?: string; confirmado?: string } = {};

  if (!input.confirmado) {
    fieldErrors.confirmado = CONFIRMACION_ANULACION_OBLIGATORIA;
  }

  const parsed = anularPagoSchema.safeParse({
    pagoId: input.pagoId,
    motivo: input.motivo,
  });

  if (!parsed.success) {
    const motivoIssue = parsed.error.issues.find((issue) => issue.path[0] === "motivo");
    if (motivoIssue) fieldErrors.motivo = motivoIssue.message;
    else if (parsed.error.issues[0]) {
      fieldErrors.motivo = parsed.error.issues[0].message;
    }
  }

  return Object.keys(fieldErrors).length > 0 ? { ok: false, fieldErrors } : { ok: true };
}

/** Convierte el texto JSON recibido del formulario en un valor seguro de parsear. */
export function parsearAplicacionesJson(
  valor: string,
): { ok: true; valor: unknown } | { ok: false } {
  if (!valor.trim()) return { ok: true, valor: [] };

  try {
    return { ok: true, valor: JSON.parse(valor) as unknown };
  } catch {
    return { ok: false };
  }
}

/** Cuotas con saldo pendiente mayor a cero, en el orden recibido de la RPC. */
export function cuotasConSaldoPendiente(cuotas: readonly CuotaSaldo[]): CuotaSaldo[] {
  return cuotas.filter((cuota) => {
    const centavos = parsearImporteACentavos(cuota.saldo);
    return centavos !== null && centavos > 0;
  });
}

/**
 * Cuotas disponibles para aplicar el saldo de un pago: excluye las que ya
 * tienen una aplicación activa de ese mismo pago.
 */
export function cuotasDisponiblesParaAplicarPago(
  cuotas: readonly CuotaSaldo[],
  cuotasConAplicacionActiva: ReadonlySet<string>,
): CuotaSaldo[] {
  return cuotasConSaldoPendiente(cuotas).filter(
    (cuota) => !cuotasConAplicacionActiva.has(cuota.id),
  );
}
