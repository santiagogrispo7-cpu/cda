"use server";

import { revalidatePath } from "next/cache";
import { getSesionVerificada } from "@/lib/auth/session-security";
import { createClient } from "@/lib/supabase/server";

export type RecuperarSolicitudState =
  | { ok: true; message: string }
  | { ok: false; message: string }
  | null;

const ERROR_NO_AUTORIZADO = "No autorizado";
const ERROR_CORREO_NO_CONFIRMADO = "El correo electrónico todavía no está confirmado";
const ERROR_DNI_NO_DISPONIBLE = "El DNI ya no está disponible para recuperar la solicitud";
const ERROR_NO_RECUPERABLE = "Solicitud no encontrada o no recuperable";
const ERROR_NO_ENCONTRADA = "Solicitud no encontrada";

function getRpcErrorMessage(errorMessage: string | undefined): string {
  if (errorMessage?.includes(ERROR_NO_AUTORIZADO)) {
    return "No autorizado. Iniciá sesión nuevamente.";
  }

  if (errorMessage?.includes(ERROR_CORREO_NO_CONFIRMADO)) {
    return "Tenés que confirmar tu correo electrónico antes de recuperar la solicitud.";
  }

  if (errorMessage?.includes(ERROR_DNI_NO_DISPONIBLE)) {
    return "El DNI ya no está disponible; no se puede recuperar la solicitud automáticamente. Comunicate con la administración del club.";
  }

  if (
    errorMessage?.includes(ERROR_NO_RECUPERABLE) ||
    errorMessage?.includes(ERROR_NO_ENCONTRADA)
  ) {
    return "La solicitud ya no se puede recuperar automáticamente. Si creés que es un error, comunicate con la administración del club.";
  }

  console.error("Error al recuperar una solicitud expirada.", {
    message: errorMessage ?? "Error desconocido",
  });
  return "No pudimos recuperar la solicitud. Intentá nuevamente en unos minutos.";
}

export async function recuperarSolicitudExpiradaAction(): Promise<RecuperarSolicitudState> {
  const supabase = await createClient();
  const sesion = await getSesionVerificada(supabase);

  if (sesion.estado !== "normal") {
    return { ok: false, message: "No autorizado. Iniciá sesión nuevamente." };
  }

  const { error } = await supabase.rpc("recuperar_solicitud_expirada");

  if (error) {
    return { ok: false, message: getRpcErrorMessage(error.message) };
  }

  revalidatePath("/solicitud-pendiente");
  return {
    ok: true,
    message: "Solicitud recuperada. Quedó nuevamente pendiente de revisión.",
  };
}
