import { z } from "zod";

export const fechaHoraRespuestaAdminSchema = z.string().refine(
  (valor) => !Number.isNaN(Date.parse(valor)),
  { message: "Fecha inválida" },
);

const procesoIdSchema = z.uuid();
const userIdSchema = z.uuid();

export const respuestaSolicitudAdminSchema = z.discriminatedUnion("resultado", [
  z.object({
    resultado: z.literal("creado"),
    proceso_id: procesoIdSchema,
    expira_en: fechaHoraRespuestaAdminSchema,
  }),
  z.object({
    resultado: z.literal("en_proceso"),
  }),
  z.object({ resultado: z.literal("no_encontrado") }),
]);

export type RespuestaSolicitudAdmin = z.infer<typeof respuestaSolicitudAdminSchema>;

export const respuestaConsultaAdminSchema = z.discriminatedUnion("resultado", [
  z.object({
    resultado: z.literal("valido"),
    expira_en: fechaHoraRespuestaAdminSchema,
  }),
  z.object({ resultado: z.literal("usado") }),
  z.object({ resultado: z.literal("expirado") }),
  z.object({ resultado: z.literal("invalido") }),
]);

export type RespuestaConsultaAdmin = z.infer<typeof respuestaConsultaAdminSchema>;

export const respuestaConsumoAdminSchema = z.discriminatedUnion("resultado", [
  z.object({
    resultado: z.literal("consumido"),
    proceso_id: procesoIdSchema,
    user_id: userIdSchema,
    expira_en: fechaHoraRespuestaAdminSchema,
  }),
  z.object({ resultado: z.literal("usado") }),
  z.object({ resultado: z.literal("expirado") }),
  z.object({ resultado: z.literal("invalido") }),
  z.object({ resultado: z.literal("no_autorizado") }),
]);

export type RespuestaConsumoAdmin = z.infer<typeof respuestaConsumoAdminSchema>;

export const respuestaFallarAdminSchema = z.discriminatedUnion("resultado", [
  z.object({
    resultado: z.literal("fallida"),
    fallida_en: fechaHoraRespuestaAdminSchema,
  }),
  z.object({ resultado: z.literal("no_encontrado") }),
  z.object({ resultado: z.literal("estado_invalido") }),
]);

export type RespuestaFallarAdmin = z.infer<typeof respuestaFallarAdminSchema>;

export const respuestaCompletarAdminSchema = z.discriminatedUnion("resultado", [
  z.object({
    resultado: z.literal("completado"),
    completada_en: fechaHoraRespuestaAdminSchema,
  }),
  z.object({ resultado: z.literal("no_encontrado") }),
  z.object({ resultado: z.literal("estado_invalido") }),
]);

export type RespuestaCompletarAdmin = z.infer<typeof respuestaCompletarAdminSchema>;

export const respuestaCancelarAdminSchema = z.discriminatedUnion("resultado", [
  z.object({
    resultado: z.literal("cancelada"),
    cancelada_en: fechaHoraRespuestaAdminSchema,
  }),
  z.object({ resultado: z.literal("no_encontrado") }),
  z.object({ resultado: z.literal("estado_invalido") }),
]);

export type RespuestaCancelarAdmin = z.infer<typeof respuestaCancelarAdminSchema>;

export type ErrorBackend =
  | { tipo: "db"; codigo?: string }
  | { tipo: "auth"; codigo?: string; estado?: number }
  | { tipo: "respuesta_invalida" };

export type ResultadoBackend<T> =
  | { ok: true; data: T }
  | { ok: false; error: ErrorBackend };

export interface BackendRecuperacionAdmin {
  solicitar(params: {
    email: string;
    tokenHash: string;
  }): Promise<ResultadoBackend<RespuestaSolicitudAdmin>>;
  consultar(tokenHash: string): Promise<ResultadoBackend<RespuestaConsultaAdmin>>;
  consumir(tokenHash: string): Promise<ResultadoBackend<RespuestaConsumoAdmin>>;
  fallar(procesoId: string, motivo?: string): Promise<ResultadoBackend<RespuestaFallarAdmin>>;
  completar(procesoId: string): Promise<ResultadoBackend<RespuestaCompletarAdmin>>;
  cancelar(procesoId: string, motivo?: string): Promise<ResultadoBackend<RespuestaCancelarAdmin>>;
  revocarSesiones(userId: string): Promise<ResultadoBackend<number>>;
  actualizarContrasena(userId: string, password: string): Promise<ResultadoBackend<void>>;
  esEmailAdministrativo(email: string): Promise<ResultadoBackend<boolean>>;
}
