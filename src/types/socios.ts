import { z } from "zod";

export const ESTADOS_SOLICITUD = ["pendiente", "aprobada", "rechazada", "expirada"] as const;

export const estadoSolicitudSchema = z.enum(ESTADOS_SOLICITUD);

export type EstadoSolicitud = z.infer<typeof estadoSolicitudSchema>;

export const ESTADOS_MEMBRESIA = ["activa", "inactiva", "baja"] as const;

export const estadoMembresiaSchema = z.enum(ESTADOS_MEMBRESIA);

export type EstadoMembresia = z.infer<typeof estadoMembresiaSchema>;

export const actorTipoMembresiaSchema = z.enum(["admin", "sistema"]);

export type ActorTipoMembresia = z.infer<typeof actorTipoMembresiaSchema>;

export const socioMembresiaEventoSchema = z.object({
  id: z.union([z.number().int().positive(), z.string()]),
  estado_anterior: estadoMembresiaSchema.nullable(),
  estado_nuevo: estadoMembresiaSchema,
  actor_user_id: z.string().nullable(),
  actor_tipo: actorTipoMembresiaSchema,
  motivo: z.string().max(300).nullable(),
  creado_en: z.string(),
});

export type SocioMembresiaEvento = z.infer<typeof socioMembresiaEventoSchema>;

export const tipoEventoSocioSchema = z.enum([
  "creada",
  "correo_confirmado",
  "expirada",
  "aprobada",
  "rechazada",
  "reabierta_usuario",
  "reabierta_admin",
]);

export type TipoEventoSocio = z.infer<typeof tipoEventoSocioSchema>;

export const actorTipoSchema = z.enum(["usuario", "admin", "sistema"]);

export type ActorTipo = z.infer<typeof actorTipoSchema>;

export const socioEventoSchema = z.object({
  id: z.union([z.number().int().positive(), z.string()]),
  socio_id: z.string(),
  tipo_evento: tipoEventoSocioSchema,
  estado_anterior: estadoSolicitudSchema.nullable(),
  estado_nuevo: estadoSolicitudSchema.nullable(),
  actor_user_id: z.string().nullable(),
  actor_tipo: actorTipoSchema,
  motivo: z.string().max(300).nullable(),
  creado_en: z.string(),
});

export type SocioEvento = z.infer<typeof socioEventoSchema>;
