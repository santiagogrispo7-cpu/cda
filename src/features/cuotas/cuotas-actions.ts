"use server";

import { revalidatePath } from "next/cache";
import { requerirGestionSocios } from "@/lib/auth/require-admin";
import { formatearMoneda } from "@/lib/formatting/moneda";
import { formatearPeriodo } from "@/lib/formatting/periodo";
import { extractFieldErrors } from "@/lib/validation/field-errors";
import type { ConfiguracionCuota, GeneracionCuotas } from "@/types/cuotas";
import {
  configurarImporteCuotaSchema,
  generarCuotasMensualesSchema,
} from "./cuotas-schema";
import {
  MENSAJE_ERROR_GENERAL_CUOTAS,
  configurarImporteCuota,
  generarCuotasMensuales,
} from "./cuotas-service";

export type ConfiguracionCuotaActionState =
  | { ok: true; message: string; configuracion: ConfiguracionCuota }
  | {
      ok: false;
      message: string;
      fieldErrors?: Partial<Record<"importe", string>>;
    }
  | null;

export type GeneracionCuotasActionState =
  | { ok: true; message: string; generacion: GeneracionCuotas }
  | {
      ok: false;
      message: string;
      fieldErrors?: Partial<Record<"periodo", string>>;
    }
  | null;

function leerTexto(formData: FormData, campo: string): string {
  const value = formData.get(campo);
  return typeof value === "string" ? value : "";
}

export async function configurarImporteCuotaAction(
  _previousState: ConfiguracionCuotaActionState,
  formData: FormData,
): Promise<ConfiguracionCuotaActionState> {
  const acceso = await requerirGestionSocios();
  if (!acceso.ok) return { ok: false, message: acceso.error };

  const importe = leerTexto(formData, "importe");
  const parsed = configurarImporteCuotaSchema.safeParse({ importe });
  if (!parsed.success) {
    const fieldErrors = extractFieldErrors<"importe">(parsed.error);
    return {
      ok: false,
      message: fieldErrors.importe ?? "Revisá el importe mensual.",
      fieldErrors,
    };
  }

  let resultado;
  try {
    resultado = await configurarImporteCuota({ importe });
  } catch {
    console.error("Error inesperado al configurar el importe de la cuota.");
    return { ok: false, message: MENSAJE_ERROR_GENERAL_CUOTAS };
  }

  if (!resultado.ok) {
    return {
      ok: false,
      message: resultado.error,
      fieldErrors: resultado.fieldErrors?.importe
        ? { importe: resultado.fieldErrors.importe }
        : undefined,
    };
  }

  revalidatePath("/admin/socios/configuracion");
  revalidatePath("/admin/socios/cuotas");

  return {
    ok: true,
    message: `Importe mensual actualizado a ${formatearMoneda(resultado.data.importe_mensual)}.`,
    configuracion: resultado.data,
  };
}

export async function generarCuotasMensualesAction(
  _previousState: GeneracionCuotasActionState,
  formData: FormData,
): Promise<GeneracionCuotasActionState> {
  const acceso = await requerirGestionSocios();
  if (!acceso.ok) return { ok: false, message: acceso.error };

  const periodo = leerTexto(formData, "periodo");
  const parsed = generarCuotasMensualesSchema.safeParse({ periodo });
  if (!parsed.success) {
    const fieldErrors = extractFieldErrors<"periodo">(parsed.error);
    return {
      ok: false,
      message: fieldErrors.periodo ?? "Revisá el período.",
      fieldErrors,
    };
  }

  let resultado;
  try {
    resultado = await generarCuotasMensuales({ periodo: parsed.data.periodo });
  } catch {
    console.error("Error inesperado al generar las cuotas mensuales.");
    return { ok: false, message: MENSAJE_ERROR_GENERAL_CUOTAS };
  }

  if (!resultado.ok) {
    return {
      ok: false,
      message: resultado.error,
      fieldErrors: resultado.fieldErrors?.periodo
        ? { periodo: resultado.fieldErrors.periodo }
        : undefined,
    };
  }

  revalidatePath("/admin/socios/configuracion");
  revalidatePath("/admin/socios/cuotas");

  const periodoGenerado = formatearPeriodo(resultado.data.periodo);
  return {
    ok: true,
    message: `Cuotas de ${periodoGenerado} procesadas: ${resultado.data.generadas} generadas y ${resultado.data.existentes} ya existentes.`,
    generacion: resultado.data,
  };
}
