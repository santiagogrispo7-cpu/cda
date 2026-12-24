import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  respuestaCancelarAdminSchema,
  respuestaCompletarAdminSchema,
  respuestaConsultaAdminSchema,
  respuestaConsumoAdminSchema,
  respuestaFallarAdminSchema,
  respuestaSolicitudAdminSchema,
  type BackendRecuperacionAdmin,
  type ErrorBackend,
  type ResultadoBackend,
} from "./backend";

function normalizarErrorRpc(error: unknown): ErrorBackend {
  if (typeof error === "object" && error !== null) {
    const record = error as Record<string, unknown>;
    return {
      tipo: "db",
      codigo: typeof record.code === "string" ? record.code : undefined,
    };
  }

  return { tipo: "db" };
}

async function ejecutarRpc<T>(
  cliente: SupabaseClient,
  nombre: string,
  parametros: Record<string, unknown>,
  schema: z.ZodType<T>,
): Promise<ResultadoBackend<T>> {
  try {
    const respuesta = await cliente.rpc(nombre, parametros);
    const data: unknown = respuesta.data;
    const error: unknown = respuesta.error;

    if (error) {
      return { ok: false, error: normalizarErrorRpc(error) };
    }

    const parsed = schema.safeParse(data);
    if (!parsed.success) {
      return { ok: false, error: { tipo: "respuesta_invalida" } };
    }

    return { ok: true, data: parsed.data };
  } catch {
    return { ok: false, error: { tipo: "db" } };
  }
}

const enteroNoNegativoSchema = z.number().int().min(0);

export function crearBackendSupabaseRecuperacionAdmin(
  cliente: SupabaseClient,
): BackendRecuperacionAdmin {
  return {
    async solicitar({ email, tokenHash }) {
      return ejecutarRpc(
        cliente,
        "admin_recuperacion_solicitar",
        { p_email: email, p_token_hash: tokenHash },
        respuestaSolicitudAdminSchema,
      );
    },

    async consultar(tokenHash) {
      return ejecutarRpc(
        cliente,
        "admin_recuperacion_consultar",
        { p_token_hash: tokenHash },
        respuestaConsultaAdminSchema,
      );
    },

    async consumir(tokenHash) {
      return ejecutarRpc(
        cliente,
        "admin_recuperacion_consumir",
        { p_token_hash: tokenHash },
        respuestaConsumoAdminSchema,
      );
    },

    async fallar(procesoId, motivo) {
      return ejecutarRpc(
        cliente,
        "admin_recuperacion_fallar",
        { p_proceso_id: procesoId, p_motivo: motivo ?? null },
        respuestaFallarAdminSchema,
      );
    },

    async completar(procesoId) {
      return ejecutarRpc(
        cliente,
        "admin_recuperacion_completar",
        { p_proceso_id: procesoId },
        respuestaCompletarAdminSchema,
      );
    },

    async cancelar(procesoId, motivo) {
      return ejecutarRpc(
        cliente,
        "admin_recuperacion_cancelar",
        { p_proceso_id: procesoId, p_motivo: motivo ?? null },
        respuestaCancelarAdminSchema,
      );
    },

    async revocarSesiones(userId) {
      return ejecutarRpc(
        cliente,
        "admin_recuperacion_revocar_sesiones",
        { p_user_id: userId },
        enteroNoNegativoSchema,
      );
    },

    async esEmailAdministrativo(email) {
      return ejecutarRpc(
        cliente,
        "admin_recuperacion_email_es_admin",
        { p_email: email },
        z.boolean(),
      );
    },

    async actualizarContrasena(userId, password) {
      try {
        const { error } = await cliente.auth.admin.updateUserById(userId, { password });

        if (error) {
          const record = error as unknown as Record<string, unknown>;
          return {
            ok: false,
            error: {
              tipo: "auth",
              codigo: typeof record.code === "string" ? record.code : undefined,
              estado: typeof record.status === "number" ? record.status : undefined,
            },
          };
        }

        return { ok: true, data: undefined };
      } catch {
        return { ok: false, error: { tipo: "auth" } };
      }
    },
  };
}
