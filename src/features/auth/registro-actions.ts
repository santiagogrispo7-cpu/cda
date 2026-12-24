"use server";

import { createClient } from "@/lib/supabase/server";
import { esErrorRateLimit, logAuthError, type AuthErrorLike } from "./auth-errors";
import { buildConfirmationCallbackUrl } from "./recovery-paths";
import {
  extractFieldErrors,
  registrationSchema,
  type RegistrationFieldErrors,
} from "./registration-schema";
import { getSiteOrigin } from "./site-origin";

export type RegistroResultado =
  | { ok: true; message: string }
  | { ok: false; message: string; fieldErrors?: RegistrationFieldErrors };

const MENSAJE_ERROR_GENERAL =
  "No pudimos completar el registro. Intentá nuevamente en unos minutos.";
const MENSAJE_EXITO =
  "Si el correo electrónico está disponible, vas a recibir un enlace para confirmar tu cuenta. Después, un administrador va a revisar tu solicitud.";
const MENSAJE_RATE_LIMIT = "Demasiados intentos. Esperá unos minutos y volvé a intentar.";
const MENSAJE_REGISTRO_NO_DISPONIBLE =
  "El registro con correo electrónico no está disponible en este momento. Comunicate con la administración del club.";
const MENSAJE_CAPTCHA =
  "No pudimos verificar que no sos un robot. Recargá la página e intentá nuevamente.";

function getSignUpErrorMessage(error: AuthErrorLike): RegistroResultado {
  const code = error.code?.trim().toLowerCase() ?? "";

  // No revelar si el correo ya está registrado: mismo resultado que un alta
  // exitosa para permitir usar el reenvío de confirmación sin enumeración.
  if (code === "user_already_exists" || code === "email_exists") {
    return { ok: true, message: MENSAJE_EXITO };
  }

  if (code === "weak_password") {
    return {
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: {
        password: "Esa contraseña no es lo suficientemente segura. Elegí una diferente.",
      },
    };
  }

  if (code === "email_address_invalid") {
    return {
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { email: "Ingresá un correo electrónico válido." },
    };
  }

  if (esErrorRateLimit(error)) {
    return { ok: false, message: MENSAJE_RATE_LIMIT };
  }

  if (code === "signup_disabled" || code === "email_provider_disabled") {
    return { ok: false, message: MENSAJE_REGISTRO_NO_DISPONIBLE };
  }

  if (code === "captcha_failed") {
    return { ok: false, message: MENSAJE_CAPTCHA };
  }

  if (code === "validation_failed") {
    return { ok: false, message: "Revisá los datos ingresados." };
  }

  // Nunca interpretar un 422 o un error desconocido como correo o DNI
  // duplicado: se registra solo metadata segura y se responde en forma general.
  logAuthError("Error al registrar socio en Supabase Auth.", error);
  return { ok: false, message: MENSAJE_ERROR_GENERAL };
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
      ...(origin ? { emailRedirectTo: buildConfirmationCallbackUrl(origin) } : {}),
    },
  });

  if (signUpError) {
    return getSignUpErrorMessage(signUpError);
  }

  if (signUpData?.user && signUpData.user.identities?.length === 0) {
    return { ok: true, message: MENSAJE_EXITO };
  }

  return { ok: true, message: MENSAJE_EXITO };
}
