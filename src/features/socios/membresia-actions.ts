"use server";

import { revalidatePath } from "next/cache";
import { obtenerAccesoAdministrativo } from "@/lib/auth/admin-access";
import { puedeGestionarSocios } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { extractFieldErrors } from "@/lib/validation/field-errors";
import { estadoMembresiaSchema, type EstadoMembresia } from "@/types/socios";
import {
  MOTIVO_MEMBRESIA_LARGO,
  MOTIVO_MEMBRESIA_OBLIGATORIO,
  cambiarEstadoMembresiaSchema,
  type CambiarEstadoMembresiaField,
  type CambiarEstadoMembresiaFieldErrors,
} from "./membresia-schema";

export type MembresiaActionState =
  | { ok: true; message: string; estado: EstadoMembresia }
  | { ok: false; message: string; fieldErrors?: CambiarEstadoMembresiaFieldErrors }
  | null;

const MENSAJE_ERROR_GENERAL =
  "No se pudo actualizar la membresía. Intentá nuevamente en unos minutos.";

const ERRORES_RPC: ReadonlyArray<{ fragmento: string; mensaje: string }> = [
  { fragmento: "No autorizado", mensaje: "No autorizado." },
  { fragmento: "El motivo es demasiado largo", mensaje: MOTIVO_MEMBRESIA_LARGO },
  { fragmento: "El motivo es obligatorio", mensaje: MOTIVO_MEMBRESIA_OBLIGATORIO },
  {
    fragmento: "no está aprobada",
    mensaje: "Solo los socios con solicitud aprobada pueden tener membresía.",
  },
  { fragmento: "ya se encuentra en ese estado", mensaje: "La membresía ya se encuentra en ese estado." },
  { fragmento: "Socio no encontrado", mensaje: "El socio ya no existe." },
  {
    fragmento: "cambió durante la operación",
    mensaje:
      "El estado de membresía cambió mientras se guardaba. Recargá la ficha e intentá nuevamente.",
  },
];

const MENSAJES_EXITO: Readonly<Record<EstadoMembresia, string>> = Object.freeze({
  activa: "Membresía activada.",
  inactiva: "Membresía inactivada.",
  baja: "Membresía dada de baja.",
});

function leerTexto(formData: FormData, campo: string): string {
  const value = formData.get(campo);
  return typeof value === "string" ? value : "";
}

function mensajeRpcSeguro(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const mensaje = (error as { message?: unknown }).message;
  return typeof mensaje === "string" ? mensaje : undefined;
}

function traducirErrorRpc(error: unknown): string {
  const mensaje = mensajeRpcSeguro(error);
  if (!mensaje) return MENSAJE_ERROR_GENERAL;

  const coincidencia = ERRORES_RPC.find(({ fragmento }) => mensaje.includes(fragmento));
  return coincidencia?.mensaje ?? MENSAJE_ERROR_GENERAL;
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

export async function cambiarEstadoMembresiaAction(
  _previousState: MembresiaActionState,
  formData: FormData,
): Promise<MembresiaActionState> {
  const parsed = cambiarEstadoMembresiaSchema.safeParse({
    socioId: leerTexto(formData, "socioId"),
    estado: leerTexto(formData, "estado"),
    motivo: leerTexto(formData, "motivo"),
    confirmado: leerTexto(formData, "confirmado") === "true",
  });

  if (!parsed.success) {
    if (parsed.error.issues.some((issue) => issue.path[0] === "socioId")) {
      return { ok: false, message: "Socio inválido." };
    }

    if (parsed.error.issues.some((issue) => issue.path[0] === "estado")) {
      return { ok: false, message: "Estado de membresía inválido." };
    }

    const fieldErrors = extractFieldErrors<CambiarEstadoMembresiaField>(parsed.error);
    return {
      ok: false,
      message:
        fieldErrors.motivo ??
        fieldErrors.confirmado ??
        "Revisá los datos del cambio de membresía.",
      fieldErrors,
    };
  }

  const { supabase, error: authError } = await requireGestionSocios();
  if (!supabase) {
    return { ok: false, message: authError };
  }

  let data: unknown;
  let error: unknown;

  try {
    const resultado = await supabase.rpc("cambiar_estado_membresia", {
      p_socio_id: parsed.data.socioId,
      p_estado: parsed.data.estado,
      p_motivo: parsed.data.motivo.length > 0 ? parsed.data.motivo : null,
    });
    data = resultado.data;
    error = resultado.error;
  } catch {
    console.error("Error inesperado al cambiar el estado de membresía.");
    return { ok: false, message: MENSAJE_ERROR_GENERAL };
  }

  if (error) {
    return { ok: false, message: traducirErrorRpc(error) };
  }

  const estadoResultado = estadoMembresiaSchema.safeParse(data);
  if (!estadoResultado.success || estadoResultado.data !== parsed.data.estado) {
    console.error("La actualización de membresía devolvió un resultado inesperado.");
    return { ok: false, message: MENSAJE_ERROR_GENERAL };
  }

  revalidatePath("/admin/socios");
  revalidatePath(`/admin/socios/${parsed.data.socioId}`);

  return {
    ok: true,
    message: MENSAJES_EXITO[estadoResultado.data],
    estado: estadoResultado.data,
  };
}
