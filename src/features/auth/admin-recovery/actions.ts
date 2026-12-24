"use server";

import {
  MENSAJE_ENLACE_ADMIN_INVALIDO,
  MENSAJE_ERROR_RESTABLECER_ADMIN,
} from "./messages";
import { restablecerContrasenaAdminServidor } from "./server";
import {
  extractFieldErrors,
  restablecerContrasenaAdminSchema,
  tokenRecuperacionAdminSchema,
  type PasswordAdminFieldErrors,
  type RestablecerContrasenaAdminField,
} from "./validation";

export type RestablecerContrasenaAdminResultado =
  | { ok: true; message: string; redirectTo: string }
  | { ok: false; message: string; fieldErrors?: PasswordAdminFieldErrors };

export async function restablecerContrasenaAdmin(
  input: unknown,
): Promise<RestablecerContrasenaAdminResultado> {
  const token =
    typeof input === "object" && input !== null && "token" in input
      ? (input as { token: unknown }).token
      : undefined;
  const tokenParsed = tokenRecuperacionAdminSchema.safeParse(token);

  if (!tokenParsed.success) {
    return { ok: false, message: MENSAJE_ENLACE_ADMIN_INVALIDO };
  }

  const parsed = restablecerContrasenaAdminSchema.safeParse(input);

  if (!parsed.success) {
    const fieldErrors = extractFieldErrors<RestablecerContrasenaAdminField>(parsed.error);

    if (fieldErrors.token) {
      return { ok: false, message: MENSAJE_ENLACE_ADMIN_INVALIDO };
    }

    const passwordFieldErrors: PasswordAdminFieldErrors = {};
    if (fieldErrors.password) {
      passwordFieldErrors.password = fieldErrors.password;
    }
    if (fieldErrors.confirmPassword) {
      passwordFieldErrors.confirmPassword = fieldErrors.confirmPassword;
    }

    return {
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: passwordFieldErrors,
    };
  }

  try {
    return await restablecerContrasenaAdminServidor({
      token: parsed.data.token,
      password: parsed.data.password,
    });
  } catch (error) {
    const metadata =
      typeof error === "object" && error !== null
        ? {
            nombre:
              typeof (error as Record<string, unknown>).name === "string"
                ? ((error as Record<string, unknown>).name as string)
                : undefined,
            codigo:
              typeof (error as Record<string, unknown>).code === "string"
                ? ((error as Record<string, unknown>).code as string)
                : undefined,
          }
        : {};

    console.error("Error inesperado al restablecer la contraseña administrativa.", metadata);
    return { ok: false, message: MENSAJE_ERROR_RESTABLECER_ADMIN };
  }
}
