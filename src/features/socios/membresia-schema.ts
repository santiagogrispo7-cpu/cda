import { z } from "zod";
import { estadoMembresiaSchema } from "@/types/socios";
import { idSocioSchema } from "./socio-id";

export const MOTIVO_MEMBRESIA_MAX = 300;

export const MOTIVO_MEMBRESIA_LARGO =
  "El motivo es demasiado largo (máximo 300 caracteres).";

export const MOTIVO_MEMBRESIA_OBLIGATORIO =
  "El motivo es obligatorio para inactivar o dar de baja una membresía.";

export const CONFIRMACION_MEMBRESIA_OBLIGATORIA =
  "Tenés que confirmar explícitamente el cambio.";

export const motivoMembresiaSchema = z
  .string()
  .trim()
  .max(MOTIVO_MEMBRESIA_MAX, MOTIVO_MEMBRESIA_LARGO);

export const cambiarEstadoMembresiaSchema = z
  .object({
    socioId: idSocioSchema,
    estado: estadoMembresiaSchema,
    motivo: motivoMembresiaSchema,
    confirmado: z.boolean(),
  })
  .superRefine((datos, ctx) => {
    if (datos.estado === "activa") return;

    if (datos.motivo.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["motivo"],
        message: MOTIVO_MEMBRESIA_OBLIGATORIO,
      });
    }

    if (!datos.confirmado) {
      ctx.addIssue({
        code: "custom",
        path: ["confirmado"],
        message: CONFIRMACION_MEMBRESIA_OBLIGATORIA,
      });
    }
  });

export type CambiarEstadoMembresiaInput = z.infer<typeof cambiarEstadoMembresiaSchema>;
export type CambiarEstadoMembresiaField = keyof CambiarEstadoMembresiaInput;
export type CambiarEstadoMembresiaFieldErrors = Partial<
  Record<CambiarEstadoMembresiaField, string>
>;
