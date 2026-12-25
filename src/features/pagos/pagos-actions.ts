"use server";

import { revalidatePath } from "next/cache";
import { requerirGestionSocios } from "@/lib/auth/require-admin";
import { extractFieldErrors } from "@/lib/validation/field-errors";
import type { Pago } from "@/types/pagos";
import {
  CONFIRMACION_ANULACION_OBLIGATORIA,
  CONFIRMACION_APLICACION_OBLIGATORIA,
  CONFIRMACION_PAGO_OBLIGATORIA,
  parsearAplicacionesJson,
} from "./formulario-pago";
import {
  MENSAJE_APLICACIONES_INVALIDAS,
  anularPagoSchema,
  aplicarPagoSchema,
  registrarPagoSchema,
} from "./pagos-schema";
import {
  MENSAJE_ERROR_GENERAL_PAGOS,
  anularPago,
  aplicarPagoACuotas,
  registrarPago,
} from "./pagos-service";

type CampoRegistroPago =
  | "socioId"
  | "importe"
  | "fechaPago"
  | "observaciones"
  | "aplicaciones"
  | "confirmado";

type CampoAplicarPago = "pagoId" | "aplicaciones" | "confirmado";
type CampoAnularPago = "pagoId" | "motivo" | "confirmado";

export type RegistrarPagoActionState =
  | { ok: true; message: string; pago: Pago }
  | {
      ok: false;
      message: string;
      fieldErrors?: Partial<Record<CampoRegistroPago, string>>;
    }
  | null;

export type AplicarPagoActionState =
  | { ok: true; message: string; pago: Pago }
  | {
      ok: false;
      message: string;
      fieldErrors?: Partial<Record<CampoAplicarPago, string>>;
    }
  | null;

export type AnularPagoActionState =
  | { ok: true; message: string; pago: Pago }
  | {
      ok: false;
      message: string;
      fieldErrors?: Partial<Record<CampoAnularPago, string>>;
    }
  | null;

function leerTexto(formData: FormData, campo: string): string {
  const value = formData.get(campo);
  return typeof value === "string" ? value : "";
}

function primerMensaje(fieldErrors: Record<string, string | undefined>): string | undefined {
  for (const mensaje of Object.values(fieldErrors)) {
    if (mensaje) return mensaje;
  }
  return undefined;
}

function revalidarCuotasAfectadas(cuotaIds: readonly string[]) {
  for (const cuotaId of new Set(cuotaIds)) {
    revalidatePath(`/admin/socios/cuotas/${cuotaId}`);
  }
}

export async function registrarPagoAction(
  _previousState: RegistrarPagoActionState,
  formData: FormData,
): Promise<RegistrarPagoActionState> {
  const acceso = await requerirGestionSocios();
  if (!acceso.ok) return { ok: false, message: acceso.error };

  const socioId = leerTexto(formData, "socioId");
  const importe = leerTexto(formData, "importe");
  const fechaPago = leerTexto(formData, "fechaPago");
  const observaciones = leerTexto(formData, "observaciones");
  const confirmado = leerTexto(formData, "confirmado") === "true";
  const aplicacionesJson = parsearAplicacionesJson(leerTexto(formData, "aplicaciones"));

  const fieldErrors: Partial<Record<CampoRegistroPago, string>> = {};

  if (!aplicacionesJson.ok) {
    fieldErrors.aplicaciones = MENSAJE_APLICACIONES_INVALIDAS;
  }

  const input = {
    socioId,
    importe,
    fechaPago,
    observaciones,
    aplicaciones: aplicacionesJson.ok ? aplicacionesJson.valor : [],
  };

  const parsed = registrarPagoSchema.safeParse(input);
  if (!parsed.success) {
    const erroresEsquema = extractFieldErrors<CampoRegistroPago>(parsed.error);
    for (const campo of [
      "socioId",
      "importe",
      "fechaPago",
      "observaciones",
      "aplicaciones",
    ] as const) {
      if (erroresEsquema[campo] && !fieldErrors[campo]) {
        fieldErrors[campo] = erroresEsquema[campo];
      }
    }
  }

  if (!confirmado) {
    fieldErrors.confirmado = CONFIRMACION_PAGO_OBLIGATORIA;
  }

  if (!parsed.success || !confirmado || !aplicacionesJson.ok) {
    return {
      ok: false,
      message: primerMensaje(fieldErrors) ?? "Revisá los datos del pago.",
      fieldErrors,
    };
  }

  let resultado;
  try {
    resultado = await registrarPago(input);
  } catch {
    console.error("Error inesperado al registrar el pago.");
    return { ok: false, message: MENSAJE_ERROR_GENERAL_PAGOS };
  }

  if (!resultado.ok) {
    const erroresServicio: Partial<Record<CampoRegistroPago, string>> = {};
    for (const campo of [
      "socioId",
      "importe",
      "fechaPago",
      "observaciones",
      "aplicaciones",
    ] as const) {
      if (resultado.fieldErrors?.[campo]) {
        erroresServicio[campo] = resultado.fieldErrors[campo];
      }
    }
    return {
      ok: false,
      message: resultado.error,
      fieldErrors: Object.keys(erroresServicio).length > 0 ? erroresServicio : undefined,
    };
  }

  revalidatePath("/admin/socios/cuotas");
  revalidatePath("/admin/socios/pagos");
  revalidatePath("/admin/socios/pagos/nuevo");
  revalidatePath(`/admin/socios/pagos/${resultado.data.id}`);
  revalidatePath(`/admin/socios/${resultado.data.socio_id}`);
  revalidarCuotasAfectadas(parsed.data.aplicaciones.map((aplicacion) => aplicacion.cuotaId));

  return {
    ok: true,
    message: "Pago registrado correctamente.",
    pago: resultado.data,
  };
}

export async function aplicarPagoAction(
  _previousState: AplicarPagoActionState,
  formData: FormData,
): Promise<AplicarPagoActionState> {
  const acceso = await requerirGestionSocios();
  if (!acceso.ok) return { ok: false, message: acceso.error };

  const pagoId = leerTexto(formData, "pagoId");
  const confirmado = leerTexto(formData, "confirmado") === "true";
  const aplicacionesJson = parsearAplicacionesJson(leerTexto(formData, "aplicaciones"));

  const fieldErrors: Partial<Record<CampoAplicarPago, string>> = {};

  if (!aplicacionesJson.ok) {
    fieldErrors.aplicaciones = MENSAJE_APLICACIONES_INVALIDAS;
  }

  const input = {
    pagoId,
    aplicaciones: aplicacionesJson.ok ? aplicacionesJson.valor : [],
  };
  const parsed = aplicarPagoSchema.safeParse(input);
  if (!parsed.success) {
    const erroresEsquema = extractFieldErrors<CampoAplicarPago>(parsed.error);
    if (erroresEsquema.pagoId) fieldErrors.pagoId = erroresEsquema.pagoId;
    if (erroresEsquema.aplicaciones && !fieldErrors.aplicaciones) {
      fieldErrors.aplicaciones = erroresEsquema.aplicaciones;
    }
  }

  if (!confirmado) {
    fieldErrors.confirmado = CONFIRMACION_APLICACION_OBLIGATORIA;
  }

  if (!parsed.success || !confirmado || !aplicacionesJson.ok) {
    return {
      ok: false,
      message: primerMensaje(fieldErrors) ?? "Revisá las aplicaciones del pago.",
      fieldErrors,
    };
  }

  let resultado;
  try {
    resultado = await aplicarPagoACuotas(input);
  } catch {
    console.error("Error inesperado al aplicar el pago a cuotas.");
    return { ok: false, message: MENSAJE_ERROR_GENERAL_PAGOS };
  }

  if (!resultado.ok) {
    const erroresServicio: Partial<Record<CampoAplicarPago, string>> = {};
    if (resultado.fieldErrors?.pagoId) erroresServicio.pagoId = resultado.fieldErrors.pagoId;
    if (resultado.fieldErrors?.aplicaciones) {
      erroresServicio.aplicaciones = resultado.fieldErrors.aplicaciones;
    }
    return {
      ok: false,
      message: resultado.error,
      fieldErrors: Object.keys(erroresServicio).length > 0 ? erroresServicio : undefined,
    };
  }

  revalidatePath(`/admin/socios/pagos/${resultado.data.id}`);
  revalidatePath("/admin/socios/pagos");
  revalidatePath("/admin/socios/cuotas");
  revalidatePath(`/admin/socios/${resultado.data.socio_id}`);
  revalidarCuotasAfectadas(parsed.data.aplicaciones.map((aplicacion) => aplicacion.cuotaId));

  return {
    ok: true,
    message: "Pago aplicado a las cuotas seleccionadas.",
    pago: resultado.data,
  };
}

export async function anularPagoAction(
  _previousState: AnularPagoActionState,
  formData: FormData,
): Promise<AnularPagoActionState> {
  const acceso = await requerirGestionSocios();
  if (!acceso.ok) return { ok: false, message: acceso.error };

  const pagoId = leerTexto(formData, "pagoId");
  const motivo = leerTexto(formData, "motivo");
  const confirmado = leerTexto(formData, "confirmado") === "true";

  const fieldErrors: Partial<Record<CampoAnularPago, string>> = {};
  const input = { pagoId, motivo };
  const parsed = anularPagoSchema.safeParse(input);
  if (!parsed.success) {
    const erroresEsquema = extractFieldErrors<CampoAnularPago>(parsed.error);
    if (erroresEsquema.pagoId) fieldErrors.pagoId = erroresEsquema.pagoId;
    if (erroresEsquema.motivo) fieldErrors.motivo = erroresEsquema.motivo;
  }

  if (!confirmado) {
    fieldErrors.confirmado = CONFIRMACION_ANULACION_OBLIGATORIA;
  }

  if (!parsed.success || !confirmado) {
    return {
      ok: false,
      message: primerMensaje(fieldErrors) ?? "Revisá los datos de la anulación.",
      fieldErrors,
    };
  }

  let resultado;
  try {
    resultado = await anularPago(input);
  } catch {
    console.error("Error inesperado al anular el pago.");
    return { ok: false, message: MENSAJE_ERROR_GENERAL_PAGOS };
  }

  if (!resultado.ok) {
    const erroresServicio: Partial<Record<CampoAnularPago, string>> = {};
    if (resultado.fieldErrors?.pagoId) erroresServicio.pagoId = resultado.fieldErrors.pagoId;
    if (resultado.fieldErrors?.motivo) erroresServicio.motivo = resultado.fieldErrors.motivo;
    return {
      ok: false,
      message: resultado.error,
      fieldErrors: Object.keys(erroresServicio).length > 0 ? erroresServicio : undefined,
    };
  }

  revalidatePath(`/admin/socios/pagos/${resultado.data.id}`);
  revalidatePath("/admin/socios/pagos");
  revalidatePath("/admin/socios/cuotas");
  revalidatePath(`/admin/socios/${resultado.data.socio_id}`);
  revalidarCuotasAfectadas(resultado.data.aplicaciones.map((aplicacion) => aplicacion.cuota_id));

  return {
    ok: true,
    message: "Pago anulado. Se revirtieron sus aplicaciones y se actualizaron las cuotas.",
    pago: resultado.data,
  };
}
