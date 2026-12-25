"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { extractFieldErrors } from "@/lib/validation/field-errors";
import { obtenerAccesoAdministrativo } from "@/lib/auth/admin-access";
import { puedeGestionarSocios } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import {
  motivoRechazoOpcionalSchema,
  reabrirSolicitudSchema,
  socioIdSchema,
  type ReabrirSolicitudField,
  type ReabrirSolicitudFieldErrors,
} from "./solicitud-admin-schema";

export type SolicitudActionState =
  | { ok: true; message: string }
  | { ok: false; message: string; fieldErrors?: ReabrirSolicitudFieldErrors }
  | null;

const ERROR_CORREO_NO_CONFIRMADO = "El correo electrónico del socio todavía no está confirmado";
const ERROR_APROBAR_PROPIA = "No podés aprobar tu propia solicitud";
const ERROR_RECHAZAR_PROPIA = "No podés rechazar tu propia solicitud";
const ERROR_SOLICITUD_VENCIDA = "La solicitud está vencida";
const ERROR_NO_AUTORIZADO = "No autorizado";
const ERROR_MOTIVO_REAPERTURA = "El motivo de reapertura es obligatorio";
const ERROR_MOTIVO_LARGO = "El motivo es demasiado largo";
const ERROR_REABRIR_PROPIA = "No podés reabrir tu propia solicitud";
const ERROR_SIN_CUENTA = "La solicitud no tiene una cuenta de usuario asociada";
const ERROR_DNI_REAPERTURA = "El DNI ya no está disponible para reabrir la solicitud";

const resultadoSolicitudSchema = z.enum(["aprobada", "rechazada", "expirada"]);
const MENSAJE_RESULTADO_EXPIRADO =
  "La solicitud estaba vencida y quedó marcada como expirada. Recargá la lista para revisar su estado.";

type ContextoRpc = "aprobar" | "rechazar" | "reabrir";

function getRpcErrorMessage(
  errorMessage: string | undefined,
  contexto: ContextoRpc,
): string | null {
  if (!errorMessage) return null;

  if (errorMessage.includes(ERROR_NO_AUTORIZADO)) {
    return "No autorizado.";
  }

  if (errorMessage.includes(ERROR_MOTIVO_LARGO)) {
    return "El motivo es demasiado largo (máximo 300 caracteres).";
  }

  if (contexto === "aprobar") {
    if (errorMessage.includes(ERROR_CORREO_NO_CONFIRMADO)) {
      return "No se puede aprobar la solicitud: el correo electrónico del socio todavía no está confirmado.";
    }

    if (errorMessage.includes(ERROR_SOLICITUD_VENCIDA)) {
      return "No se puede aprobar la solicitud: la reserva de DNI está vencida.";
    }

    if (errorMessage.includes(ERROR_APROBAR_PROPIA)) {
      return "No podés aprobar tu propia solicitud.";
    }

    return null;
  }

  if (contexto === "rechazar") {
    if (errorMessage.includes(ERROR_RECHAZAR_PROPIA)) {
      return "No podés rechazar tu propia solicitud.";
    }

    return null;
  }

  if (errorMessage.includes(ERROR_MOTIVO_REAPERTURA)) {
    return "El motivo de reapertura es obligatorio.";
  }

  if (errorMessage.includes(ERROR_REABRIR_PROPIA)) {
    return "No podés reabrir tu propia solicitud.";
  }

  if (errorMessage.includes(ERROR_SIN_CUENTA)) {
    return "No se puede reabrir la solicitud: no tiene una cuenta de usuario asociada.";
  }

  if (errorMessage.includes(ERROR_DNI_REAPERTURA)) {
    return "No se puede reabrir la solicitud: el DNI ya no está disponible.";
  }

  return null;
}

async function requireGestionSocios() {
  const supabase = await createClient();
  const acceso = await obtenerAccesoAdministrativo(
    supabase,
    () => supabase.rpc("acceso_administrativo_bloqueado"),
    { permitirRol: puedeGestionarSocios },
  );

  if (!acceso.permitido) {
    return { supabase: null, error: "No autorizado." } as const;
  }

  return { supabase, error: null } as const;
}

function leerTexto(formData: FormData, campo: string): string {
  const value = formData.get(campo);
  return typeof value === "string" ? value : "";
}

export async function aprobarSolicitudAction(
  _previousState: SolicitudActionState,
  formData: FormData,
): Promise<SolicitudActionState> {
  const parsedSocioId = socioIdSchema.safeParse(leerTexto(formData, "socioId"));
  if (!parsedSocioId.success) {
    return { ok: false, message: "Solicitud inválida." };
  }

  const { supabase, error: authError } = await requireGestionSocios();
  if (!supabase) {
    return { ok: false, message: authError };
  }

  const { data, error } = await supabase.rpc("aprobar_solicitud", {
    p_socio_id: parsedSocioId.data,
  });

  if (error) {
    return {
      ok: false,
      message:
        getRpcErrorMessage(error.message, "aprobar") ??
        "No se pudo aprobar la solicitud. Puede que ya haya sido revisada.",
    };
  }

  const parsedResultado = resultadoSolicitudSchema.safeParse(data);
  if (!parsedResultado.success) {
    return {
      ok: false,
      message: "No se pudo aprobar la solicitud. Puede que ya haya sido revisada.",
    };
  }

  if (parsedResultado.data === "expirada") {
    revalidatePath("/admin/solicitudes");
    return { ok: false, message: MENSAJE_RESULTADO_EXPIRADO };
  }

  if (parsedResultado.data !== "aprobada") {
    return {
      ok: false,
      message: "No se pudo aprobar la solicitud. Puede que ya haya sido revisada.",
    };
  }

  revalidatePath("/admin/solicitudes");
  revalidatePath("/admin/socios");
  revalidatePath(`/admin/socios/${parsedSocioId.data}`);
  return { ok: true, message: "Solicitud aprobada." };
}

export async function rechazarSolicitudAction(
  _previousState: SolicitudActionState,
  formData: FormData,
): Promise<SolicitudActionState> {
  const parsedSocioId = socioIdSchema.safeParse(leerTexto(formData, "socioId"));
  if (!parsedSocioId.success) {
    return { ok: false, message: "Solicitud inválida." };
  }

  const parsedMotivo = motivoRechazoOpcionalSchema.safeParse(leerTexto(formData, "motivo"));
  if (!parsedMotivo.success) {
    return {
      ok: false,
      message:
        parsedMotivo.error.issues[0]?.message ??
        "El motivo es demasiado largo (máximo 300 caracteres).",
    };
  }

  const { supabase, error: authError } = await requireGestionSocios();
  if (!supabase) {
    return { ok: false, message: authError };
  }

  const { data, error } = await supabase.rpc("rechazar_solicitud", {
    p_socio_id: parsedSocioId.data,
    p_motivo: parsedMotivo.data || null,
  });

  if (error) {
    return {
      ok: false,
      message:
        getRpcErrorMessage(error.message, "rechazar") ??
        "No se pudo rechazar la solicitud. Puede que ya haya sido revisada.",
    };
  }

  const parsedResultado = resultadoSolicitudSchema.safeParse(data);
  if (!parsedResultado.success) {
    return {
      ok: false,
      message: "No se pudo rechazar la solicitud. Puede que ya haya sido revisada.",
    };
  }

  if (parsedResultado.data === "expirada") {
    revalidatePath("/admin/solicitudes");
    return { ok: false, message: MENSAJE_RESULTADO_EXPIRADO };
  }

  if (parsedResultado.data !== "rechazada") {
    return {
      ok: false,
      message: "No se pudo rechazar la solicitud. Puede que ya haya sido revisada.",
    };
  }

  revalidatePath("/admin/solicitudes");
  return { ok: true, message: "Solicitud rechazada." };
}

export async function reabrirSolicitudAction(
  _previousState: SolicitudActionState,
  formData: FormData,
): Promise<SolicitudActionState> {
  const parsed = reabrirSolicitudSchema.safeParse({
    socioId: leerTexto(formData, "socioId"),
    motivo: leerTexto(formData, "motivo"),
  });

  if (!parsed.success) {
    if (parsed.error.issues.some((issue) => issue.path[0] === "socioId")) {
      return { ok: false, message: "Solicitud inválida." };
    }

    const fieldErrors = extractFieldErrors<ReabrirSolicitudField>(parsed.error);
    return {
      ok: false,
      message: fieldErrors.motivo ?? "Revisá el motivo de reapertura.",
      fieldErrors,
    };
  }

  const { supabase, error: authError } = await requireGestionSocios();
  if (!supabase) {
    return { ok: false, message: authError };
  }

  const { error } = await supabase.rpc("reabrir_solicitud_admin", {
    p_socio_id: parsed.data.socioId,
    p_motivo: parsed.data.motivo,
  });

  if (error) {
    return {
      ok: false,
      message:
        getRpcErrorMessage(error.message, "reabrir") ??
        "No se pudo reabrir la solicitud. Puede que ya haya sido revisada.",
    };
  }

  revalidatePath("/admin/solicitudes");
  return { ok: true, message: "Solicitud reabierta." };
}
