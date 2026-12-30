import { z } from "zod";
import { estadoMembresiaSchema, estadoSolicitudSchema } from "@/types/socios";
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
  membresia_estado: estadoMembresiaSchema.nullable(),
});

export type SocioActual = z.infer<typeof socioActualSchema>;

export type CuentaActual =
  | { estado: "sin_sesion" }
  | { estado: "sesion_invalida" }
  | { estado: "error" }
  | { estado: "personal"; email: string | null }
  | { estado: "con_socio"; email: string; socio: SocioActual };

function getEmailDeClaims(claims: Record<string, unknown>): string | null {
  const email = claims.email;

  if (typeof email !== "string") {
    return null;
  }

  const normalizado = email.trim();
  return normalizado ? normalizado : null;
}

/**
 * Devuelve el estado de la cuenta personal autenticada y su vínculo con la
 * membresía del club. Diferencia explícitamente la ausencia de socio
 * (`personal`) de un error de datos (`error`) para no mostrar información
 * incorrecta en el espacio personal.
 */
export async function getCuentaActual(): Promise<CuentaActual> {
  const supabase = await createClient();
  const sesion = await getSesionVerificada(supabase);

  if (sesion.estado === "sin_sesion") {
    return { estado: "sin_sesion" };
  }

  if (sesion.estado !== "normal") {
    return { estado: "sesion_invalida" };
  }

  const emailSesion = getEmailDeClaims(sesion.claims);

  const { error: materializacionError } = await supabase.rpc(
    "materializar_reservas_vencidas",
  );

  if (materializacionError) {
    console.error("Error al materializar reservas vencidas.", {
      code: materializacionError.code,
    });
    return { estado: "error" };
  }

  const { data: row, error: rowError } = await supabase
    .from("socios")
    .select(
      "id, user_id, nombre, apellido, email, rol, estado, motivo_rechazo, confirmado_en, expira_en, membresia_estado",
    )
    .eq("user_id", sesion.userId)
    .maybeSingle();

  if (rowError) {
    console.error("Error al consultar la cuenta del socio.", {
      code: rowError.code,
    });
    return { estado: "error" };
  }

  if (!row) {
    return { estado: "personal", email: emailSesion };
  }

  const parsed = socioActualSchema.safeParse(row);
  if (!parsed.success) {
    console.error("La cuenta del socio tiene un formato inesperado.");
    return { estado: "error" };
  }

  const email = parsed.data.email.trim() || emailSesion || "";

  return {
    estado: "con_socio",
    email,
    socio: parsed.data,
  };
}
