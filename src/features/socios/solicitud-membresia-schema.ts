import { z } from "zod";
import { extractFieldErrors as extractGenericFieldErrors } from "@/lib/validation/field-errors";

const dniSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/\D/g, ""))
  .refine((value) => /^\d{7,8}$/.test(value), "Ingresá un DNI válido (7 u 8 dígitos).");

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

export const solicitudMembresiaSchema = z.object({
  dni: dniSchema,
  nombre: nombreSchema,
  apellido: apellidoSchema,
  fechaNacimiento: fechaNacimientoSchema,
  telefono: telefonoSchema,
});

export type SolicitudMembresiaInput = z.infer<typeof solicitudMembresiaSchema>;
export type SolicitudMembresiaField = keyof SolicitudMembresiaInput;
export type SolicitudMembresiaFieldErrors = Partial<
  Record<SolicitudMembresiaField, string>
>;

export function extractFieldErrors(error: z.ZodError): SolicitudMembresiaFieldErrors {
  return extractGenericFieldErrors<SolicitudMembresiaField>(error);
}
