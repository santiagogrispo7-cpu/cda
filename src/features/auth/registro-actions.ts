"use server";

import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import {
  extractFieldErrors,
  registrationSchema,
  type RegistrationFieldErrors,
} from "./registration-schema";

export type RegistroResultado =
  | { ok: true; message: string }
  | { ok: false; message: string; fieldErrors?: RegistrationFieldErrors };

const MENSAJE_ERROR_GENERAL =
  "No pudimos completar el registro. Intentá nuevamente en unos minutos.";

const MENSAJE_EXITO =
  "Te enviamos un correo de confirmación. Abrí el enlace para confirmar tu cuenta; después, un administrador va a revisar tu solicitud.";

async function getSiteOrigin(): Promise<string | undefined> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");

  const requestHeaders = await headers();
  const origin = requestHeaders.get("origin");
  if (origin) return origin;

  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  if (!host) return undefined;

  const protocol = requestHeaders.get("x-forwarded-proto") ?? "http";
  return `${protocol}://${host}`;
}

export async function registrarSocio(input: unknown): Promise<RegistroResultado> {
  const parsed = registrationSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: extractFieldErrors(parsed.error),
    };
  }

  const { dni, nombre, apellido, fechaNacimiento, telefono, email, password } = parsed.data;
  const supabase = await createClient();

  const { data: dniDisponible, error: dniError } = await supabase.rpc("dni_disponible", {
    p_dni: dni,
  });

  if (dniError || typeof dniDisponible !== "boolean") {
    return { ok: false, message: MENSAJE_ERROR_GENERAL };
  }

  if (!dniDisponible) {
    return {
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { dni: "Ya existe una solicitud registrada con ese DNI." },
    };
  }

  const origin = await getSiteOrigin();

  const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        dni,
        nombre,
        apellido,
        fecha_nacimiento: fechaNacimiento,
        telefono,
      },
      ...(origin ? { emailRedirectTo: `${origin}/auth/callback` } : {}),
    },
  });

  if (signUpError) {
    if (signUpError.status === 422 || /already registered/i.test(signUpError.message)) {
      return {
        ok: false,
        message: "Revisá los datos ingresados.",
        fieldErrors: { email: "Ya existe una cuenta con ese correo electrónico." },
      };
    }

    // Si otra solicitud simultánea tomó el mismo DNI, el índice único parcial
    // rechaza el alta en la base y acá devolvemos el error en el campo.
    const { data: sigueDisponible } = await supabase.rpc("dni_disponible", { p_dni: dni });

    if (sigueDisponible === false) {
      return {
        ok: false,
        message: "Revisá los datos ingresados.",
        fieldErrors: { dni: "Ya existe una solicitud registrada con ese DNI." },
      };
    }

    return { ok: false, message: MENSAJE_ERROR_GENERAL };
  }

  if (signUpData.user && signUpData.user.identities?.length === 0) {
    return {
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { email: "Ya existe una cuenta con ese correo electrónico." },
    };
  }

  return { ok: true, message: MENSAJE_EXITO };
}
