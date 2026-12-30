import { z } from "zod";
import { crearClienteSupabaseAdmin } from "@/lib/supabase/admin";

const sesionRecuperacionSchema = z.object({
  userId: z.uuid(),
  sessionId: z.uuid(),
});

const fechaHoraSchema = z.string().refine(
  (valor) => !Number.isNaN(Date.parse(valor)),
  { message: "Fecha inválida" },
);

export type ErrorRecuperacionSesion =
  | { tipo: "validacion" }
  | { tipo: "configuracion" }
  | { tipo: "respuesta_invalida" }
  | { tipo: "db"; codigo?: string };

export type ResultadoRecuperacionSesion<T> =
  | { ok: true; data: T }
  | { ok: false; error: ErrorRecuperacionSesion };

function normalizarErrorRpc(error: unknown): ErrorRecuperacionSesion {
  if (typeof error === "object" && error !== null) {
    const record = error as Record<string, unknown>;
    return {
      tipo: "db",
      codigo: typeof record.code === "string" ? record.code : undefined,
    };
  }

  return { tipo: "db" };
}

export async function registrarSesionRecuperacionServidor(input: {
  userId: string;
  sessionId: string;
}): Promise<ResultadoRecuperacionSesion<{ expiraEn: string }>> {
  const parsed = sesionRecuperacionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: { tipo: "validacion" } };
  }

  const cliente = crearClienteSupabaseAdmin();
  if (!cliente) {
    return { ok: false, error: { tipo: "configuracion" } };
  }

  try {
    const { data, error } = await cliente.rpc("recuperacion_registrar_sesion", {
      p_user_id: parsed.data.userId,
      p_session_id: parsed.data.sessionId,
    });

    if (error) {
      return { ok: false, error: normalizarErrorRpc(error) };
    }

    const expiraEn = fechaHoraSchema.safeParse(data);
    if (!expiraEn.success) {
      return { ok: false, error: { tipo: "respuesta_invalida" } };
    }

    return { ok: true, data: { expiraEn: expiraEn.data } };
  } catch {
    return { ok: false, error: { tipo: "db" } };
  }
}

export async function invalidarSesionRecuperacionServidor(input: {
  userId: string;
  sessionId: string;
}): Promise<ResultadoRecuperacionSesion<boolean>> {
  const parsed = sesionRecuperacionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: { tipo: "validacion" } };
  }

  const cliente = crearClienteSupabaseAdmin();
  if (!cliente) {
    return { ok: false, error: { tipo: "configuracion" } };
  }

  try {
    const { data, error } = await cliente.rpc("recuperacion_invalidar_sesion", {
      p_user_id: parsed.data.userId,
      p_session_id: parsed.data.sessionId,
    });

    if (error) {
      return { ok: false, error: normalizarErrorRpc(error) };
    }

    const parsedData = z.boolean().safeParse(data);
    if (!parsedData.success) {
      return { ok: false, error: { tipo: "respuesta_invalida" } };
    }

    return { ok: true, data: parsedData.data };
  } catch {
    return { ok: false, error: { tipo: "db" } };
  }
}
