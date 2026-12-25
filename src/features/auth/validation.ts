import { z } from "zod";
import { extractFieldErrors } from "@/lib/validation/field-errors";

export { extractFieldErrors };

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function getEmailError(email: string): string | undefined {
  const normalized = email.trim();

  if (!normalized) {
    return "Ingresá tu correo electrónico.";
  }

  if (!EMAIL_PATTERN.test(normalized)) {
    return "Ingresá un correo electrónico válido.";
  }

  return undefined;
}

export function getRequiredError(value: string, message: string): string | undefined {
  return value.trim() ? undefined : message;
}

export const accesoSchema = z.enum(["socio", "admin"]);

export type Acceso = z.infer<typeof accesoSchema>;

export const emailSchema = z
  .string()
  .trim()
  .min(1, "Ingresá tu correo electrónico.")
  .max(254, "El correo electrónico es demasiado largo.")
  .regex(EMAIL_PATTERN, "Ingresá un correo electrónico válido.");

export const passwordSchema = z
  .string()
  .min(8, "La contraseña debe tener al menos 8 caracteres.")
  .max(72, "La contraseña es demasiado larga.")
  .regex(/[a-z]/, "La contraseña debe incluir al menos una letra minúscula.")
  .regex(/[A-Z]/, "La contraseña debe incluir al menos una letra mayúscula.")
  .regex(/\d/, "La contraseña debe incluir al menos un número.");

export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1, "Ingresá tu contraseña.")
    .max(72, "La contraseña es demasiado larga."),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type LoginField = keyof LoginInput;
export type LoginFieldErrors = Partial<Record<LoginField, string>>;

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ForgotPasswordField = keyof ForgotPasswordInput;
export type ForgotPasswordFieldErrors = Partial<Record<ForgotPasswordField, string>>;

export const reenvioConfirmacionSchema = z.object({
  email: emailSchema,
});

export type ReenvioConfirmacionInput = z.infer<typeof reenvioConfirmacionSchema>;
export type ReenvioConfirmacionField = keyof ReenvioConfirmacionInput;
export type ReenvioConfirmacionFieldErrors = Partial<
  Record<ReenvioConfirmacionField, string>
>;

export const nuevaPasswordSchema = z
  .string()
  .min(1, "Ingresá una contraseña nueva.")
  .pipe(passwordSchema);

export const resetPasswordSchema = z
  .object({
    password: nuevaPasswordSchema,
    confirmPassword: z.string().min(1, "Repetí tu contraseña nueva."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Las contraseñas no coinciden.",
  });

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ResetPasswordField = keyof ResetPasswordInput;
export type ResetPasswordFieldErrors = Partial<Record<ResetPasswordField, string>>;
