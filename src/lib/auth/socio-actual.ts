import { z } from "zod";
import { estadoSolicitudSchema } from "@/types/socios";
import { getSesionVerificada } from "@/lib/auth/session-security";
import { createClient } from "@/lib/supabase/server";

export const socioActualSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  nombre: z.string(),
  apellido: z.string(),
  email: z.string(),
  rol: z.enum(["socio", "admin", "contadora", "secretaria"]),
  estado: estadoSolicitudSchema,
  motivo_rechazo: z.string().nullable(),
  confirmado_en: z.string().nullable(),
  expira_en: z.string().nullable(),
});

export type SocioActual = z.infer<typeof socioActualSchema>;

/**
 * Devuelve la solicitud de socio del usuario autenticado (o null si no hay
 * sesión normal ni solicitud). Antes de consultar materializa las reservas
 * vencidas para que el estado mostrado no quede desactualizado sin pg_cron.
 */
export async function getSocioActual(): Promise<SocioActual | null> {
  const supabase = await createClient();
  const sesion = await getSesionVerificada(supabase);

  if (sesion.estado !== "normal") {
    return null;
  }

  const { error: materializacionError } = await supabase.rpc(
    "materializar_reservas_vencidas",
  );

  if (materializacionError) {
    return null;
  }

  const { data: row, error: rowError } = await supabase
    .from("socios")
    .select(
      "id, user_id, nombre, apellido, email, rol, estado, motivo_rechazo, confirmado_en, expira_en",
    )
    .eq("user_id", sesion.userId)
    .maybeSingle();

  if (rowError || !row) {
    return null;
  }

  const parsed = socioActualSchema.safeParse(row);
  return parsed.success ? parsed.data : null;
}
