"use server";

import { obtenerRolPersonalDeAppMetadata } from "@/lib/auth/roles";
import { getSesionVerificada } from "@/lib/auth/session-security";
import { createClient } from "@/lib/supabase/server";
import { esErrorRateLimit, logAuthError, type AuthErrorLike } from "./auth-errors";
import { buildRecoveryCallbackUrl, getRecoveryNextPath } from "./recovery-paths";
import { getSiteOrigin } from "./site-origin";
import {
  accesoSchema,
  extractFieldErrors,
  forgotPasswordSchema,
  resetPasswordSchema,
  type ForgotPasswordField,
  type ForgotPasswordFieldErrors,
  type ResetPasswordField,
  type ResetPasswordFieldErrors,
} from "./validation";

export type SolicitudRecuperacionResultado =
  | { ok: true; message: string }
  | { ok: false; message: string; fieldErrors?: ForgotPasswordFieldErrors };

export type RestablecerContrasenaResultado =
  | { ok: true; message: string; redirectTo: string }
  | { ok: false; message: string; fieldErrors?: ResetPasswordFieldErrors };

const MENSAJE_RECUPERACION_ENVIADA =
  "Si existe una cuenta con ese correo, vas a recibir un enlace para restablecer tu contraseña.";
const MENSAJE_ERROR_RECUPERACION =
  "No pudimos enviar el correo de recuperación. Intentá nuevamente en unos minutos.";
const MENSAJE_ERROR_RESTABLECER =
  "No pudimos actualizar tu contraseña. Intentá nuevamente en unos minutos.";
const MENSAJE_ENLACE_INVALIDO =
  "El enlace para restablecer la contraseña venció o no es válido. Pedí uno nuevo.";
const MENSAJE_CONTRASENA_ACTUALIZADA =
  "Tu contraseña se actualizó correctamente. Volvé a iniciar sesión con la nueva contraseña.";
const MENSAJE_RATE_LIMIT = "Demasiados intentos. Esperá unos minutos y volvé a intentar.";

function getRecoveryErrorMessage(error: AuthErrorLike): string {
  if (esErrorRateLimit(error)) {
    return MENSAJE_RATE_LIMIT;
  }

  logAuthError("Error al solicitar la recuperación de contraseña.", error);
  return MENSAJE_ERROR_RECUPERACION;
}

function esSesionDeRecuperacionInvalida(error: AuthErrorLike): boolean {
  const message = error.message?.toLowerCase() ?? "";
  const code = error.code?.toLowerCase() ?? "";

  return (
    error.status === 401 ||
    error.status === 403 ||
    code.includes("session") ||
    code === "bad_jwt" ||
    code === "refresh_token_not_found" ||
    message.includes("session") ||
    message.includes("jwt") ||
    message.includes("not authenticated") ||
    message.includes("expired")
  );
}

function getResetPasswordErrorMessage(error: AuthErrorLike): string {
  const message = error.message?.toLowerCase() ?? "";
  const code = error.code?.toLowerCase() ?? "";

  if (esSesionDeRecuperacionInvalida(error)) {
    return MENSAJE_ENLACE_INVALIDO;
  }

  if (code === "same_password" || message.includes("should be different")) {
    return "La contraseña nueva debe ser distinta de la anterior.";
  }

  if (
    code === "weak_password" ||
    message.includes("weak") ||
    message.includes("known to be") ||
    message.includes("password is too short")
  ) {
    return "Esa contraseña no es lo suficientemente segura. Elegí una diferente.";
  }

  if (esErrorRateLimit(error)) {
    return MENSAJE_RATE_LIMIT;
  }

  logAuthError("Error al restablecer la contraseña.", error);
  return MENSAJE_ERROR_RESTABLECER;
}

function getSafeErrorMetadata(error: unknown): AuthErrorLike {
  if (typeof error !== "object" || error === null) {
    return {};
  }

  const record = error as Record<string, unknown>;
  return {
    status: typeof record.status === "number" ? record.status : undefined,
    code: typeof record.code === "string" ? record.code : undefined,
  };
}

async function cerrarSesionTrasCambio(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<void> {
  try {
    const { error } = await supabase.auth.signOut({ scope: "global" });
    if (!error) return;

    logAuthError(
      "No se pudo cerrar la sesión global tras cambiar la contraseña; se intenta el cierre local.",
      error,
    );
  } catch (error) {
    logAuthError(
      "Error inesperado al cerrar la sesión global tras cambiar la contraseña; se intenta el cierre local.",
      getSafeErrorMetadata(error),
    );
  }

  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      logAuthError("No se pudo cerrar la sesión local tras cambiar la contraseña.", error);
    }
  } catch (error) {
    logAuthError(
      "Error inesperado al cerrar la sesión local tras cambiar la contraseña.",
      getSafeErrorMetadata(error),
    );
  }
}

export async function solicitarRecuperacion(
  input: unknown,
  acceso: unknown = "socio",
): Promise<SolicitudRecuperacionResultado> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: extractFieldErrors<ForgotPasswordField>(parsed.error),
    };
  }

  const parsedAcceso = accesoSchema.safeParse(acceso);
  if (!parsedAcceso.success) {
    return { ok: false, message: MENSAJE_ERROR_RECUPERACION };
  }

  const supabase = await createClient();
  const origin = await getSiteOrigin();
  const nextPath = getRecoveryNextPath(parsedAcceso.data);
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    ...(origin ? { redirectTo: buildRecoveryCallbackUrl(origin, nextPath) } : {}),
  });

  if (error) {
    return { ok: false, message: getRecoveryErrorMessage(error) };
  }

  return { ok: true, message: MENSAJE_RECUPERACION_ENVIADA };
}

export async function restablecerContrasena(
  input: unknown,
): Promise<RestablecerContrasenaResultado> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: extractFieldErrors<ResetPasswordField>(parsed.error),
    };
  }

  const supabase = await createClient();
  const sesion = await getSesionVerificada(supabase);

  // Solo una sesión de recuperación puede cambiar la contraseña: una sesión
  // normal, inválida o ausente no debe usar este flujo.
  if (sesion.estado !== "recuperacion") {
    return { ok: false, message: MENSAJE_ENLACE_INVALIDO };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    return { ok: false, message: getResetPasswordErrorMessage(error) };
  }

  const esPersonal = obtenerRolPersonalDeAppMetadata(sesion.appMetadata) !== null;
  const redirectTo = esPersonal
    ? "/admin/login?contrasena-actualizada=1"
    : "/login?contrasena-actualizada=1";

  await cerrarSesionTrasCambio(supabase);

  return {
    ok: true,
    message: MENSAJE_CONTRASENA_ACTUALIZADA,
    redirectTo,
  };
}
