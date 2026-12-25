import { z } from "zod";

export const FECHA_ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function esFechaCalendarioValida(valor: string): boolean {
  const coincidencia = FECHA_ISO_PATTERN.exec(valor);
  if (!coincidencia) return false;

  const anio = Number(coincidencia[1]);
  const mes = Number(coincidencia[2]);
  const dia = Number(coincidencia[3]);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));

  return (
    fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia
  );
}

export const fechaISOOutputSchema = z
  .string({ error: "La fecha es inválida." })
  .regex(FECHA_ISO_PATTERN, "La fecha es inválida.")
  .refine(esFechaCalendarioValida, "La fecha es inválida.");
