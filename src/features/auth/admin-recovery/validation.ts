import { z } from "zod";
import {
  extractFieldErrors,
  nuevaPasswordSchema,
  resetPasswordSchema,
  type ResetPasswordField,
  type ResetPasswordFieldErrors,
} from "@/features/auth/validation";

export { extractFieldErrors, resetPasswordSchema };
export type { ResetPasswordField, ResetPasswordFieldErrors };

export const TOKEN_RECUPERACION_ADMIN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const tokenRecuperacionAdminSchema = z
  .string()
  .regex(TOKEN_RECUPERACION_ADMIN_PATTERN, "El enlace para restablecer la contraseña no es válido.");

export const restablecerContrasenaAdminSchema = z
  .object({
    token: tokenRecuperacionAdminSchema,
    password: nuevaPasswordSchema,
    confirmPassword: z.string().min(1, "Repetí tu contraseña nueva."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Las contraseñas no coinciden.",
  });

export type RestablecerContrasenaAdminInput = z.infer<typeof restablecerContrasenaAdminSchema>;
export type RestablecerContrasenaAdminField = keyof RestablecerContrasenaAdminInput;
export type RestablecerContrasenaAdminFieldErrors = Partial<
  Record<RestablecerContrasenaAdminField, string>
>;
export type PasswordAdminFieldErrors = Partial<Record<"password" | "confirmPassword", string>>;
