"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type SolicitudActionState = { ok: boolean; message: string } | null;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ERROR_CORREO_NO_CONFIRMADO = "El correo electrónico del socio todavía no está confirmado";
const ERROR_APROBAR_PROPIA = "No podés aprobar tu propia solicitud";
const ERROR_RECHAZAR_PROPIA = "No podés rechazar tu propia solicitud";
const ERROR_SOLICITUD_VENCIDA = "La solicitud está vencida";

function getRpcErrorMessage(errorMessage: string | undefined): string | null {
  if (errorMessage?.includes(ERROR_CORREO_NO_CONFIRMADO)) {
    return "No se puede aprobar la solicitud: el correo electrónico del socio todavía no está confirmado.";
  }

  if (errorMessage?.includes(ERROR_SOLICITUD_VENCIDA)) {
    return "No se puede aprobar la solicitud: la reserva de DNI está vencida.";
  }

  if (errorMessage?.includes(ERROR_APROBAR_PROPIA)) {
    return "No podés aprobar tu propia solicitud.";
  }

  if (errorMessage?.includes(ERROR_RECHAZAR_PROPIA)) {
    return "No podés rechazar tu propia solicitud.";
  }

  return null;
}

async function requireAdmin() {
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();

  if (userError || userData.user?.app_metadata?.role !== "admin") {
    return { supabase: null, error: "No autorizado." } as const;
  }

  return { supabase, error: null } as const;
}

export async function aprobarSolicitudAction(
  _previousState: SolicitudActionState,
  formData: FormData,
): Promise<SolicitudActionState> {
  const socioId = formData.get("socioId");

  if (typeof socioId !== "string" || !UUID_PATTERN.test(socioId)) {
    return { ok: false, message: "Solicitud inválida." };
  }

  const { supabase, error: authError } = await requireAdmin();
  if (!supabase) {
    return { ok: false, message: authError };
  }

  const { error } = await supabase.rpc("aprobar_solicitud", { p_socio_id: socioId });

  if (error) {
    return {
      ok: false,
      message:
        getRpcErrorMessage(error.message) ??
        "No se pudo aprobar la solicitud. Puede que ya haya sido revisada.",
    };
  }

  revalidatePath("/admin/solicitudes");
  return { ok: true, message: "Solicitud aprobada." };
}

export async function rechazarSolicitudAction(
  _previousState: SolicitudActionState,
  formData: FormData,
): Promise<SolicitudActionState> {
  const socioId = formData.get("socioId");
  const motivoRaw = formData.get("motivo");
  const motivo = typeof motivoRaw === "string" ? motivoRaw.trim() : "";

  if (typeof socioId !== "string" || !UUID_PATTERN.test(socioId)) {
    return { ok: false, message: "Solicitud inválida." };
  }

  if (motivo.length > 300) {
    return { ok: false, message: "El motivo es demasiado largo (máximo 300 caracteres)." };
  }

  const { supabase, error: authError } = await requireAdmin();
  if (!supabase) {
    return { ok: false, message: authError };
  }

  const { error } = await supabase.rpc("rechazar_solicitud", {
    p_socio_id: socioId,
    p_motivo: motivo || null,
  });

  if (error) {
    return {
      ok: false,
      message:
        getRpcErrorMessage(error.message) ??
        "No se pudo rechazar la solicitud. Puede que ya haya sido revisada.",
    };
  }

  revalidatePath("/admin/solicitudes");
  return { ok: true, message: "Solicitud rechazada." };
}
