"use server";

import { revalidatePath } from "next/cache";
import { getSesionVerificada } from "@/lib/auth/session-security";
import { createClient } from "@/lib/supabase/server";
import {
  extractFieldErrors,
  solicitudMembresiaSchema,
  type SolicitudMembresiaField,
  type SolicitudMembresiaFieldErrors,
} from "./solicitud-membresia-schema";

export type SolicitudMembresiaResultado =
  | { ok: true; message: string }
  | { ok: false; message: string; fieldErrors?: SolicitudMembresiaFieldErrors };

const MENSAJE_ERROR_GENERAL =
  "No pudimos enviar tu solicitud. Intentá nuevamente en unos minutos.";
const MENSAJE_DATOS_INVALIDOS = "Revisá los datos ingresados.";
const MENSAJE_EXITO =
  "Tu solicitud de membresía fue enviada. Quedó pendiente de revisión.";

const ERRORES_VALIDACION_RPC: Record<
  string,
  { campo: SolicitudMembresiaField; mensaje: string }
> = {
  "Ingresá un DNI válido (7 u 8 dígitos).": {
    campo: "dni",
    mensaje: "Ingresá un DNI válido (7 u 8 dígitos).",
  },
  "Ingresá tu nombre.": { campo: "nombre", mensaje: "Ingresá tu nombre." },
  "El nombre es demasiado largo.": {
    campo: "nombre",
    mensaje: "El nombre es demasiado largo.",
  },
  "Ingresá un nombre válido.": { campo: "nombre", mensaje: "Ingresá un nombre válido." },
  "Ingresá tu apellido.": { campo: "apellido", mensaje: "Ingresá tu apellido." },
  "El apellido es demasiado largo.": {
    campo: "apellido",
    mensaje: "El apellido es demasiado largo.",
  },
  "Ingresá un apellido válido.": {
    campo: "apellido",
    mensaje: "Ingresá un apellido válido.",
  },
  "Ingresá tu fecha de nacimiento.": {
    campo: "fechaNacimiento",
    mensaje: "Ingresá tu fecha de nacimiento.",
  },
  "Ingresá una fecha de nacimiento válida.": {
    campo: "fechaNacimiento",
    mensaje: "Ingresá una fecha de nacimiento válida.",
  },
  "Ingresá tu teléfono.": { campo: "telefono", mensaje: "Ingresá tu teléfono." },
  "El teléfono es demasiado largo.": {
    campo: "telefono",
    mensaje: "El teléfono es demasiado largo.",
  },
  "Ingresá un teléfono válido.": {
    campo: "telefono",
    mensaje: "Ingresá un teléfono válido.",
  },
};

type RpcErrorLike = {
  message?: string;
  code?: string;
};

function getSolicitudErrorMessage(error: RpcErrorLike): SolicitudMembresiaResultado {
  const message = error.message?.trim() ?? "";

  if (message.includes("Ya tenés una solicitud de socio registrada")) {
    return {
      ok: false,
      message:
        "Ya tenés una solicitud de socio registrada. Podés ver su estado en tu espacio personal.",
    };
  }

  if (message.includes("El DNI ya está registrado en una solicitud o socio activo")) {
    return {
      ok: false,
      message: MENSAJE_DATOS_INVALIDOS,
      fieldErrors: {
        dni: "El DNI ya está registrado en una solicitud o socio activo.",
      },
    };
  }

  for (const [mensajeRpc, errorCampo] of Object.entries(ERRORES_VALIDACION_RPC)) {
    if (message.includes(mensajeRpc)) {
      return {
        ok: false,
        message: MENSAJE_DATOS_INVALIDOS,
        fieldErrors: { [errorCampo.campo]: errorCampo.mensaje },
      };
    }
  }

  if (message.includes("Tenés que confirmar tu correo electrónico")) {
    return {
      ok: false,
      message: "Tenés que confirmar tu correo electrónico antes de solicitar la membresía.",
    };
  }

  if (message.includes("No autorizado")) {
    return { ok: false, message: "No autorizado. Iniciá sesión nuevamente." };
  }

  if (message.includes("Tu cuenta no tiene un correo electrónico disponible")) {
    return { ok: false, message: "Tu cuenta no tiene un correo electrónico disponible." };
  }

  console.error("Error al solicitar la membresía.", { code: error.code });
  return { ok: false, message: MENSAJE_ERROR_GENERAL };
}

export async function solicitarMembresia(
  input: unknown,
): Promise<SolicitudMembresiaResultado> {
  const parsed = solicitudMembresiaSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      message: MENSAJE_DATOS_INVALIDOS,
      fieldErrors: extractFieldErrors(parsed.error),
    };
  }

  const supabase = await createClient();
  const sesion = await getSesionVerificada(supabase);

  if (sesion.estado !== "normal") {
    return { ok: false, message: "No autorizado. Iniciá sesión nuevamente." };
  }

  const { error } = await supabase.rpc("solicitar_asociacion", {
    p_dni: parsed.data.dni,
    p_nombre: parsed.data.nombre,
    p_apellido: parsed.data.apellido,
    p_fecha_nacimiento: parsed.data.fechaNacimiento,
    p_telefono: parsed.data.telefono,
  });

  if (error) {
    return getSolicitudErrorMessage(error);
  }

  revalidatePath("/inicio");
  revalidatePath("/solicitud");

  return { ok: true, message: MENSAJE_EXITO };
}
