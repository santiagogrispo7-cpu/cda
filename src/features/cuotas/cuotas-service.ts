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
import { MENSAJE_PERIODO_INVALIDO } from "@/lib/validation/periodos";
import {
  actualizacionVencidasSchema,
  configuracionCuotaSchema,
  generacionCuotasSchema,
  type ActualizacionVencidas,
  type ConfiguracionCuota,
  type GeneracionCuotas,
} from "@/types/cuotas";
import { saldosSocioSchema, type SaldosSocio } from "@/types/pagos";
import {
  configurarImporteCuotaSchema,
  consultarSaldosSocioSchema,
  generarCuotasMensualesSchema,
} from "./cuotas-schema";

export const MENSAJE_ERROR_GENERAL_CUOTAS =
  "No se pudo completar la operación de cuotas. Intentá nuevamente en unos minutos.";

const ERRORES_RPC: readonly MapeoErrorRpc[] = [
  { fragmento: "No autorizado", mensaje: "No autorizado." },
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
    fragmento: "El período debe tener formato YYYY-MM",
    mensaje: MENSAJE_PERIODO_INVALIDO,
    campo: "periodo",
  },
  {
    fragmento: "Configurá el importe mensual antes de generar cuotas",
    mensaje: "Configurá el importe mensual antes de generar cuotas.",
  },
  {
    fragmento: "Socio no encontrado",
    mensaje: "El socio no existe.",
    campo: "socioId",
  },
];

/**
 * Actualiza el importe mensual configurado. Las cuotas ya generadas conservan
 * el importe con el que nacieron.
 */
export async function configurarImporteCuota(
  input: unknown,
): Promise<ResultadoServicio<ConfiguracionCuota>> {
  const parsed = configurarImporteCuotaSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = extractFieldErrors<"importe">(parsed.error);
    return {
      ok: false,
      error: fieldErrors.importe ?? "Revisá el importe mensual.",
      fieldErrors,
    };
  }

  const acceso = await requerirGestionSocios();
  if (!acceso.ok) return acceso;

  let data: unknown;
  let error: unknown;

  try {
    const resultado = await acceso.supabase.rpc("configurar_importe_cuota", {
      p_importe: centavosAImporteNumericoRpc(parsed.data.importe),
    });
    data = resultado.data;
    error = resultado.error;
  } catch {
    console.error("Error inesperado al configurar el importe de la cuota.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_CUOTAS };
  }

  if (error) {
    return {
      ok: false,
      ...traducirErrorRpc(error, ERRORES_RPC, MENSAJE_ERROR_GENERAL_CUOTAS),
    };
  }

  const configuracion = configuracionCuotaSchema.safeParse(data);
  if (
    !configuracion.success ||
    configuracion.data.importe_mensual !== formatearCentavosAImporteDecimal(parsed.data.importe)
  ) {
    console.error("La configuración del importe de cuota devolvió un resultado inesperado.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_CUOTAS };
  }

  return { ok: true, data: configuracion.data };
}

/**
 * Genera las cuotas del período para todos los socios con membresía activa.
 * La RPC es idempotente: las cuotas existentes se conservan sin cambios.
 */
export async function generarCuotasMensuales(
  input: unknown,
): Promise<ResultadoServicio<GeneracionCuotas>> {
  const parsed = generarCuotasMensualesSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = extractFieldErrors<"periodo">(parsed.error);
    return {
      ok: false,
      error: fieldErrors.periodo ?? "Revisá el período.",
      fieldErrors,
    };
  }

  const acceso = await requerirGestionSocios();
  if (!acceso.ok) return acceso;

  let data: unknown;
  let error: unknown;

  try {
    const resultado = await acceso.supabase.rpc("generar_cuotas_mensuales", {
      p_periodo: parsed.data.periodo,
    });
    data = resultado.data;
    error = resultado.error;
  } catch {
    console.error("Error inesperado al generar las cuotas mensuales.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_CUOTAS };
  }

  if (error) {
    return {
      ok: false,
      ...traducirErrorRpc(error, ERRORES_RPC, MENSAJE_ERROR_GENERAL_CUOTAS),
    };
  }

  const generacion = generacionCuotasSchema.safeParse(data);
  if (!generacion.success || generacion.data.periodo !== parsed.data.periodo) {
    console.error("La generación de cuotas devolvió un resultado inesperado.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_CUOTAS };
  }

  return { ok: true, data: generacion.data };
}

/**
 * Consulta las cuotas, pagos, aplicaciones y saldos de un socio. Los estados
 * y saldos se derivan de las aplicaciones activas al momento de consultar.
 */
export async function consultarSaldosSocio(
  input: unknown,
): Promise<ResultadoServicio<SaldosSocio>> {
  const parsed = consultarSaldosSocioSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = extractFieldErrors<"socioId">(parsed.error);
    return {
      ok: false,
      error: fieldErrors.socioId ?? "Socio inválido.",
      fieldErrors,
    };
  }

  const acceso = await requerirGestionSocios();
  if (!acceso.ok) return acceso;

  let data: unknown;
  let error: unknown;

  try {
    const resultado = await acceso.supabase.rpc("consultar_saldos_socio", {
      p_socio_id: parsed.data.socioId,
    });
    data = resultado.data;
    error = resultado.error;
  } catch {
    console.error("Error inesperado al consultar los saldos del socio.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_CUOTAS };
  }

  if (error) {
    return {
      ok: false,
      ...traducirErrorRpc(error, ERRORES_RPC, MENSAJE_ERROR_GENERAL_CUOTAS),
    };
  }

  const saldos = saldosSocioSchema.safeParse(data);
  if (!saldos.success || saldos.data.socio_id !== parsed.data.socioId) {
    console.error("La consulta de saldos devolvió un resultado inesperado.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_CUOTAS };
  }

  return { ok: true, data: saldos.data };
}

/**
 * Materializa como `vencida` toda cuota impaga cuyo plazo de gracia ya expiró.
 * Las cuotas con saldo pendiente (incluyendo las antes clasificadas como "parcial")
 * que hayan superado la fecha de gracia pasan a estado `vencida`.
 */
export async function actualizarCuotasVencidas(): Promise<
  ResultadoServicio<ActualizacionVencidas>
> {
  const acceso = await requerirGestionSocios();
  if (!acceso.ok) return acceso;

  let data: unknown;
  let error: unknown;

  try {
    const resultado = await acceso.supabase.rpc("actualizar_cuotas_vencidas");
    data = resultado.data;
    error = resultado.error;
  } catch {
    console.error("Error inesperado al actualizar las cuotas vencidas.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_CUOTAS };
  }

  if (error) {
    return {
      ok: false,
      ...traducirErrorRpc(error, ERRORES_RPC, MENSAJE_ERROR_GENERAL_CUOTAS),
    };
  }

  const actualizacion = actualizacionVencidasSchema.safeParse(data);
  if (!actualizacion.success) {
    console.error("La actualización de cuotas vencidas devolvió un resultado inesperado.");
    return { ok: false, error: MENSAJE_ERROR_GENERAL_CUOTAS };
  }

  return { ok: true, data: actualizacion.data };
}
