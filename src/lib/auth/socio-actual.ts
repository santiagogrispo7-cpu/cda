import { z } from "zod";
import { estadoSolicitudSchema } from "@/types/socios";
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
 * Devuelve la solicitud de socio del usuario autenticado (o null si no hay sesión
 * ni solicitud). La consulta queda filtrada por RLS: cada usuario solo ve su fila.
 */
export async function getSocioActual(): Promise<SocioActual | null> {
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();

  if (userError || !userData.user) {
    return null;
  }

  const { data: row, error: rowError } = await supabase
    .from("socios")
    .select(
      "id, user_id, nombre, apellido, email, rol, estado, motivo_rechazo, confirmado_en, expira_en",
    )
    .eq("user_id", userData.user.id)
    .maybeSingle();

  if (rowError || !row) {
    return null;
  }

  const parsed = socioActualSchema.safeParse(row);
  return parsed.success ? parsed.data : null;
}
