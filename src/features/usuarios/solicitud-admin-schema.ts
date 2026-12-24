import { z } from "zod";

export const SOCIO_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const socioIdSchema = z.string().regex(SOCIO_ID_PATTERN, "Solicitud inválida.");

export const motivoRechazoOpcionalSchema = z
  .string()
  .trim()
  .max(300, "El motivo es demasiado largo (máximo 300 caracteres).");

export const reabrirSolicitudSchema = z.object({
  socioId: socioIdSchema,
  motivo: z
    .string()
    .trim()
    .min(1, "El motivo de reapertura es obligatorio.")
    .max(300, "El motivo es demasiado largo (máximo 300 caracteres)."),
});

export type ReabrirSolicitudInput = z.infer<typeof reabrirSolicitudSchema>;
export type ReabrirSolicitudField = keyof ReabrirSolicitudInput;
export type ReabrirSolicitudFieldErrors = Partial<Record<ReabrirSolicitudField, string>>;
