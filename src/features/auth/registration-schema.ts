import { z } from "zod";
import { EMAIL_PATTERN } from "./validation";

const nombreSchema = z
  .string()
  .trim()
  .min(2, "Ingresá tu nombre.")
  .max(80, "El nombre es demasiado largo.")
  .regex(/^[\p{L}][\p{L}\s'-]*$/u, "Ingresá un nombre válido.");

const apellidoSchema = z
  .string()
  .trim()
  .min(2, "Ingresá tu apellido.")
  .max(80, "El apellido es demasiado largo.")
  .regex(/^[\p{L}][\p{L}\s'-]*$/u, "Ingresá un apellido válido.");

export const dniSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/\D/g, ""))
  .refine((value) => /^\d{7,8}$/.test(value), "Ingresá un DNI válido (7 u 8 dígitos).");

function esFechaNacimientoValida(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    return false;
  }

  if (year < 1900) return false;
  if (date.getTime() > Date.now()) return false;

  return true;
}

const fechaNacimientoSchema = z
  .string()
  .trim()
  .min(1, "Ingresá tu fecha de nacimiento.")
  .refine(esFechaNacimientoValida, "Ingresá una fecha de nacimiento válida.");

const telefonoSchema = z
  .string()
  .trim()
  .min(1, "Ingresá tu teléfono.")
  .max(20, "El teléfono es demasiado largo.")
  .refine(
    (value) => /^[0-9+()\-.\s]{6,20}$/.test(value) && value.replace(/\D/g, "").length >= 6,
    "Ingresá un teléfono válido.",
  );

const emailSchema = z
  .string()
  .trim()
  .min(1, "Ingresá tu correo electrónico.")
  .regex(EMAIL_PATTERN, "Ingresá un correo electrónico válido.");

export const passwordSchema = z
  .string()
  .min(8, "La contraseña debe tener al menos 8 caracteres.")
  .max(72, "La contraseña es demasiado larga.")
  .regex(/[a-z]/, "La contraseña debe incluir al menos una letra minúscula.")
  .regex(/[A-Z]/, "La contraseña debe incluir al menos una letra mayúscula.")
  .regex(/\d/, "La contraseña debe incluir al menos un número.");

const step1Fields = {
  dni: dniSchema,
  nombre: nombreSchema,
  apellido: apellidoSchema,
  fechaNacimiento: fechaNacimientoSchema,
  telefono: telefonoSchema,
};

const step2Fields = {
  email: emailSchema,
  password: passwordSchema,
  confirmPassword: z.string().min(1, "Repetí tu contraseña."),
  aceptaTerminos: z
    .boolean()
    .refine((value) => value === true, "Tenés que aceptar los términos y condiciones."),
};

export const step1Schema = z.object(step1Fields);

export const step2Schema = z
  .object(step2Fields)
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Las contraseñas no coinciden.",
  });

export const registrationSchema = z
  .object({ ...step1Fields, ...step2Fields })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Las contraseñas no coinciden.",
  });

export type Step1Input = z.infer<typeof step1Schema>;
export type Step2Input = z.infer<typeof step2Schema>;
export type RegistrationInput = z.infer<typeof registrationSchema>;

export type RegistrationField = keyof RegistrationInput;
export type RegistrationFieldErrors = Partial<Record<RegistrationField, string>>;

export function extractFieldErrors(error: z.ZodError): RegistrationFieldErrors {
  const errors: RegistrationFieldErrors = {};

  for (const issue of error.issues) {
    const field = issue.path[0];
    if (typeof field === "string" && !(field in errors)) {
      errors[field as RegistrationField] = issue.message;
    }
  }

  return errors;
}
