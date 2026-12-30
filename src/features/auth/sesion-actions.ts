"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { obtenerAccesoAdministrativo } from "@/lib/auth/admin-access";
import { getSesionVerificada } from "@/lib/auth/session-security";
import { esErrorRateLimit, logAuthError, type AuthErrorLike } from "./auth-errors";
import { MENSAJE_ACCESO_ADMIN_BLOQUEADO } from "./admin-recovery/messages";
import {
  accesoSchema,
  extractFieldErrors,
  loginSchema,
  type Acceso,
  type LoginField,
  type LoginFieldErrors,
} from "./validation";

export type InicioSesionResultado =
  | { ok: true; redirectTo: string | null; message?: string }
  | { ok: false; message: string; fieldErrors?: LoginFieldErrors };

const MENSAJE_ERROR_GENERAL = "No pudimos iniciar sesión. Intentá nuevamente en unos minutos.";
const MENSAJE_CREDENCIALES = "El correo electrónico o la contraseña no son correctos.";
const MENSAJE_CORREO_NO_CONFIRMADO =
  "Tenés que confirmar tu correo electrónico antes de iniciar sesión. Revisá tu bandeja de entrada.";
const MENSAJE_RATE_LIMIT = "Demasiados intentos. Esperá unos minutos y volvé a intentar.";
const MENSAJE_SIN_PERMISO_ADMIN =
  "Esta cuenta no tiene permiso para acceder al panel administrativo.";

const destinoAcceso = z.object({
  destino: z.enum(["socio", "admin"]),
});

function getLoginErrorMessage(error: AuthErrorLike): string {
  const message = error.message?.toLowerCase() ?? "";
  const code = error.code?.toLowerCase() ?? "";

  if (code === "invalid_credentials" || message.includes("invalid login credentials")) {
    return MENSAJE_CREDENCIALES;
  }

  if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return MENSAJE_CORREO_NO_CONFIRMADO;
  }

  if (esErrorRateLimit(error)) {
    return MENSAJE_RATE_LIMIT;
  }

  logAuthError("Error al iniciar sesión en Supabase Auth.", error);
  return MENSAJE_ERROR_GENERAL;
}

async function cerrarSesionLocal(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) {
    logAuthError("No se pudo cerrar la sesión local tras rechazar el acceso.", error);
  }
}

export async function iniciarSesion(
  input: unknown,
  acceso: Acceso = "socio",
): Promise<InicioSesionResultado> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: extractFieldErrors<LoginField>(parsed.error),
    };
  }

  const parsedAcceso = accesoSchema.safeParse(acceso);
  if (!parsedAcceso.success) {
    return { ok: false, message: MENSAJE_ERROR_GENERAL };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    return { ok: false, message: getLoginErrorMessage(error) };
  }

  if (parsedAcceso.data === "admin") {
    const acceso = await obtenerAccesoAdministrativo(supabase, () =>
      supabase.rpc("acceso_administrativo_bloqueado"),
    );

    if (!acceso.permitido) {
      await cerrarSesionLocal(supabase);

      if (acceso.motivo === "rol") {
        return { ok: false, message: MENSAJE_SIN_PERMISO_ADMIN };
      }

      if (acceso.motivo === "bloqueado") {
        return { ok: false, message: MENSAJE_ACCESO_ADMIN_BLOQUEADO };
      }

      return { ok: false, message: MENSAJE_ERROR_GENERAL };
    }

    if (acceso.rol === "admin_contenido") {
      return { ok: true, redirectTo: "/admin/contenido" };
    }

    return { ok: true, redirectTo: "/admin/solicitudes" };
  }

  const sesion = await getSesionVerificada(supabase);
  if (sesion.estado !== "normal") {
    await cerrarSesionLocal(supabase);
    return { ok: false, message: MENSAJE_ERROR_GENERAL };
  }

  // La cuenta personal es independiente de la membresía: toda sesión normal
  // ingresa a su espacio personal, tenga o no una solicitud de socio.
  return { ok: true, redirectTo: "/inicio" };
}

export async function cerrarSesionAction(formData: FormData): Promise<void> {
  const parsedDestino = destinoAcceso.safeParse({
    destino: formData.get("destino"),
  });
  const destination =
    parsedDestino.success && parsedDestino.data.destino === "admin" ? "/admin/login" : "/login";

  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) {
    logAuthError("No se pudo cerrar la sesión.", error);
  }

  redirect(destination);
}
