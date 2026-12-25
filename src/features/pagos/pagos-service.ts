import { requerirGestionSocios } from "@/lib/auth/require-admin";
import type { ResultadoServicio } from "@/lib/resultados";
import { traducirErrorRpc, type MapeoErrorRpc } from "@/lib/supabase/rpc-errors";
import { extractFieldErrors } from "@/lib/validation/field-errors";
import {
  MENSAJE_IMPORTE_CERO,
  MENSAJE_IMPORTE_INVALIDO,
  MENSAJE_IMPORTE_MAXIMO,
  centavosAImporteNumericoRpc,
  formatearCentavosAImporteDecimal,
} from "@/lib/validation/montos";
import { pagoSchema, type Pago } from "@/types/pagos";
import {
  MENSAJE_APLICACIONES_OBLIGATORIAS,
  MENSAJE_APLICACIONES_SUPERAN_PAGO,
  MENSAJE_CUOTA_REPETIDA,
  MENSAJE_FECHA_PAGO_FUTURA,
  MENSAJE_FECHA_PAGO_INVALIDA,
  MENSAJE_FECHA_PAGO_OBLIGATORIA,
  MENSAJE_MOTIVO_LARGO,
  MENSAJE_MOTIVO_OBLIGATORIO,
  MENSAJE_OBSERVACIONES_LARGO,
  anularPagoSchema,
  aplicarPagoSchema,
  registrarPagoSchema,
  type AplicacionPagoInput,
} from "./pagos-schema";

export const MENSAJE_ERROR_GENERAL_PAGOS =
  "No se pudo completar la operación de pagos. Intentá nuevamente en unos minutos.";

export const MENSAJE_SALDO_PAGO_EXCEDIDO = "Las aplicaciones superan el saldo disponible del pago.";
export const MENSAJE_SALDO_CUOTA_EXCEDIDO = "El importe aplicado supera el saldo de la cuota.";
export const MENSAJE_CUOTA_APLICACION_DUPLICADA =
  "La cuota ya tiene una aplicación activa de este pago.";
export const MENSAJE_CUOTA_AJENA = "La cuota no pertenece al socio del pago.";
export const MENSAJE_PAGO_ANULADO_NO_APLICABLE = "El pago está anulado y no puede aplicarse.";
export const MENSAJE_PAGO_YA_ANULADO = "El pago ya está anulado.";

const ERRORES_RPC: readonly MapeoErrorRpc[] = [
  { fragmento: "No autorizado", mensaje: "No autorizado." },
  { fragmento: "Socio inválido", mensaje: "Socio inválido.", campo: "socioId" },
  { fragmento: "Socio no encontrado", mensaje: "El socio no existe.", campo: "socioId" },
  {
    fragmento: "El socio no tiene una membresía aprobada",
    mensaje: "El socio no tiene una membresía aprobada.",
  },
  {
    fragmento: "El importe debe ser mayor a cero",
    mensaje: MENSAJE_IMPORTE_CERO,
    campo: "importe",
  },
  {
    fragmento: "El importe debe tener como máximo dos decimales",
    mensaje: MENSAJE_IMPORTE_INVALIDO,
    campo: "importe",
  },
  {
    fragmento: "El importe supera el máximo permitido",
    mensaje: MENSAJE_IMPORTE_MAXIMO,
    campo: "importe",
  },
  {
    fragmento: "La fecha de pago es obligatoria",
    mensaje: MENSAJE_FECHA_PAGO_OBLIGATORIA,
    campo: "fechaPago",
  },
  {
    fragmento: "La fecha de pago no puede ser futura",
    mensaje: MENSAJE_FECHA_PAGO_FUTURA,
    campo: "fechaPago",
  },
  {
    fragmento: "La fecha de pago es inválida",
    mensaje: MENSAJE_FECHA_PAGO_INVALIDA,
    campo: "fechaPago",
  },
  {
    fragmento: "Las observaciones son demasiado largas",
    mensaje: MENSAJE_OBSERVACIONES_LARGO,
    campo: "observaciones",
  },
  {
    fragmento: "Las aplicaciones de pago deben ser una lista",
    mensaje: "Las aplicaciones del pago son inválidas.",
    campo: "aplicaciones",
  },
  {
    fragmento: "Debés indicar al menos una cuota para aplicar el pago",
    mensaje: MENSAJE_APLICACIONES_OBLIGATORIAS,
    campo: "aplicaciones",
  },
  {
    fragmento: "Cada aplicación de pago debe ser un objeto",
    mensaje: "Las aplicaciones del pago son inválidas.",
    campo: "aplicaciones",
  },
  {
    fragmento: "Cada aplicación debe indicar cuota_id e importe",
    mensaje: "Cada aplicación debe indicar una cuota y un importe.",
    campo: "aplicaciones",
  },
  {
    fragmento: "La cuota de la aplicación es inválida",
    mensaje: "La cuota seleccionada es inválida.",
    campo: "aplicaciones",
  },
  {
    fragmento: "El importe de la aplicación es inválido",
    mensaje: "El importe de la aplicación es inválido.",
    campo: "aplicaciones",
  },
  {
    fragmento: "La cuota está repetida en las aplicaciones del pago",
    mensaje: MENSAJE_CUOTA_REPETIDA,
    campo: "aplicaciones",
  },
  {
    fragmento: "Las aplicaciones superan el importe del pago",
    mensaje: MENSAJE_APLICACIONES_SUPERAN_PAGO,
    campo: "aplicaciones",
  },
  {
    fragmento: "Las aplicaciones superan el saldo disponible del pago",
    mensaje: MENSAJE_SALDO_PAGO_EXCEDIDO,
    campo: "aplicaciones",
  },
  {
    fragmento: "El importe aplicado supera el saldo de la cuota",
    mensaje: MENSAJE_SALDO_CUOTA_EXCEDIDO,
    campo: "aplicaciones",
  },
  {
    fragmento: "La cuota ya tiene una aplicación activa de este pago",
    mensaje: MENSAJE_CUOTA_APLICACION_DUPLICADA,
    campo: "aplicaciones",
  },
  {
    fragmento: "La cuota no pertenece al socio del pago",
    mensaje: MENSAJE_CUOTA_AJENA,
    campo: "aplicaciones",
  },
  {
    fragmento: "Cuota no encontrada",
    mensaje: "La cuota no existe.",
    campo: "aplicaciones",
  },
  { fragmento: "Pago inválido", mensaje: "El pago es inválido." },
  {
    fragmento: "Pago no encontrado o anulado",
    mensaje: "El pago no existe o está anulado.",
  },
  { fragmento: "Pago no encontrado", mensaje: "El pago no existe." },
  {
    fragmento: "El pago está anulado y no puede aplicarse",
    mensaje: MENSAJE_PAGO_ANULADO_NO_APLICABLE,
  },
  { fragmento: "El pago ya está anulado", mensaje: MENSAJE_PAGO_YA_ANULADO },
  {
    fragmento: "El motivo de anulación es obligatorio",
    mensaje: MENSAJE_MOTIVO_OBLIGATORIO,
    campo: "motivo",
  },
  {
    fragmento: "El motivo de anulación es demasiado largo",
    mensaje: MENSAJE_MOTIVO_LARGO,
    campo: "motivo",
  },
  {
    fragmento: "La aplicación cambió durante la anulación del pago",
    mensaje: "El pago cambió durante la operación. Recargá e intentá nuevamente.",
  },
];

type RegistrarPagoField = "socioId" | "importe" | "fechaPago" | "observaciones" | "aplicaciones";
type AplicarPagoField = "pagoId" | "aplicaciones";
type AnularPagoField = "pagoId" | "motivo";

function aplicacionesParaRpc(aplicaciones: readonly AplicacionPagoInput[]) {
  return aplicaciones.map((aplicacion) => ({
    cuota_id: aplicacion.cuotaId,
    importe: centavosAImporteNumericoRpc(aplicacion.importe),
  }));
}

function parsearPago(data: unknown): Pago | null {
  const resultado = pagoSchema.safeParse(data);
  return resultado.success ? resultado.data : null;
}

/**
 * Registra un pago en sede y, opcionalmente, lo aplica a una o varias cuotas
 * del socio en la misma transacción.
 */
export async function registrarPago(input: unknown): Promise<ResultadoServicio<Pago>> {
  const parsed = registrarPagoSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = extractFieldErrors<RegistrarPagoField>(parsed.error);
    return {
      ok: false,
      error: Object.values(fieldErrors)[0] ?? "Revisá los datos del pago.",
      fieldErrors,
    };
  }

  const acceso = await requerirGestionSocios();
  if (!acceso.ok) return acceso;

  let data: unknown;
  let error: unknown;

  try {
    const resultado = await acceso.supabase.rpc("registrar_pago", {
      p_socio_id: parsed.data.socioId,
      p_importe: centavosAImporteNumericoRpc(parsed.data.importe),
      p_fecha_pago: parsed.data.fechaPago,
      p_observaciones: parsed.data.observaciones,
      p_aplicaciones: aplicacionesParaRpc(parsed.data.aplicaciones),
    });
    data = resultado.data;
    error = resultado.error;
  } catch {
    console.error("Error inesperado al registrar el pago.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_PAGOS };
  }

  if (error) {
    return {
      ok: false,
      ...traducirErrorRpc(error, ERRORES_RPC, MENSAJE_ERROR_GENERAL_PAGOS),
    };
  }

  const pago = parsearPago(data);
  if (
    !pago ||
    pago.socio_id !== parsed.data.socioId ||
    pago.estado !== "activo" ||
    pago.importe !== formatearCentavosAImporteDecimal(parsed.data.importe) ||
    pago.fecha_pago !== parsed.data.fechaPago ||
    pago.observaciones !== parsed.data.observaciones
  ) {
    console.error("El registro del pago devolvió un resultado inesperado.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_PAGOS };
  }

  return { ok: true, data: pago };
}

/**
 * Aplica el saldo disponible de un pago activo a una o varias cuotas del mismo
 * socio. La RPC valida saldos, pertenencia y duplicados dentro de una
 * transacción con bloqueo por socio.
 */
export async function aplicarPagoACuotas(input: unknown): Promise<ResultadoServicio<Pago>> {
  const parsed = aplicarPagoSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = extractFieldErrors<AplicarPagoField>(parsed.error);
    return {
      ok: false,
      error: Object.values(fieldErrors)[0] ?? "Revisá las aplicaciones del pago.",
      fieldErrors,
    };
  }

  const acceso = await requerirGestionSocios();
  if (!acceso.ok) return acceso;

  let data: unknown;
  let error: unknown;

  try {
    const resultado = await acceso.supabase.rpc("aplicar_pago_a_cuotas", {
      p_pago_id: parsed.data.pagoId,
      p_aplicaciones: aplicacionesParaRpc(parsed.data.aplicaciones),
    });
    data = resultado.data;
    error = resultado.error;
  } catch {
    console.error("Error inesperado al aplicar el pago a cuotas.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_PAGOS };
  }

  if (error) {
    return {
      ok: false,
      ...traducirErrorRpc(error, ERRORES_RPC, MENSAJE_ERROR_GENERAL_PAGOS),
    };
  }

  const pago = parsearPago(data);
  if (!pago || pago.id !== parsed.data.pagoId || pago.estado !== "activo") {
    console.error("La aplicación del pago devolvió un resultado inesperado.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_PAGOS };
  }

  return { ok: true, data: pago };
}

/**
 * Anula un pago de forma lógica. La RPC revierte atómicamente todas sus
 * aplicaciones activas, conserva el historial y recalcula los estados de las
 * cuotas afectadas.
 */
export async function anularPago(input: unknown): Promise<ResultadoServicio<Pago>> {
  const parsed = anularPagoSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = extractFieldErrors<AnularPagoField>(parsed.error);
    return {
      ok: false,
      error: Object.values(fieldErrors)[0] ?? "Revisá los datos de la anulación.",
      fieldErrors,
    };
  }

  const acceso = await requerirGestionSocios();
  if (!acceso.ok) return acceso;

  let data: unknown;
  let error: unknown;

  try {
    const resultado = await acceso.supabase.rpc("anular_pago", {
      p_pago_id: parsed.data.pagoId,
      p_motivo: parsed.data.motivo,
    });
    data = resultado.data;
    error = resultado.error;
  } catch {
    console.error("Error inesperado al anular el pago.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_PAGOS };
  }

  if (error) {
    return {
      ok: false,
      ...traducirErrorRpc(error, ERRORES_RPC, MENSAJE_ERROR_GENERAL_PAGOS),
    };
  }

  const pago = parsearPago(data);
  if (
    !pago ||
    pago.id !== parsed.data.pagoId ||
    pago.estado !== "anulado" ||
    pago.motivo_anulacion !== parsed.data.motivo ||
    pago.importe_aplicado !== "0.00" ||
    pago.saldo_disponible !== "0.00"
  ) {
    console.error("La anulación del pago devolvió un resultado inesperado.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_PAGOS };
  }

  return { ok: true, data: pago };
}
