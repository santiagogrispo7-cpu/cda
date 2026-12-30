import { z } from "zod";
import {
  emailSchema,
  extractFieldErrors as extractGenericFieldErrors,
  passwordSchema,
} from "./validation";

export { passwordSchema };

export const registrationSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Repetí tu contraseña."),
    aceptaTerminos: z
      .boolean()
      .refine((value) => value === true, "Tenés que aceptar los términos y condiciones."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Las contraseñas no coinciden.",
  });

export type RegistrationInput = z.infer<typeof registrationSchema>;

export type RegistrationField = keyof RegistrationInput;
export type RegistrationFieldErrors = Partial<Record<RegistrationField, string>>;

export function extractFieldErrors(error: z.ZodError): RegistrationFieldErrors {
  return extractGenericFieldErrors<RegistrationField>(error);
}
