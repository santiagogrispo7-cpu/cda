import { createClient } from "@/lib/supabase/server";
import { obtenerAccesoAdministrativo } from "./admin-access";
import { puedeGestionarContenido, puedeGestionarSocios } from "./roles";

export type ClienteSupabaseServidor = Awaited<ReturnType<typeof createClient>>;

export type ResultadoAccesoGestionSocios =
  | { ok: true; supabase: ClienteSupabaseServidor; userId: string }
  | { ok: false; error: "No autorizado." };

export type ResultadoAccesoGestionContenido = ResultadoAccesoGestionSocios;

/**
 * Autorización centralizada para servicios administrativos de socios, cuotas y
 * pagos. Exige sesión normal verificada, rol habilitado para gestionar socios
 * (`admin_general` o `admin_socios`) y ausencia de bloqueo administrativo.
 */
export async function requerirGestionSocios(): Promise<ResultadoAccesoGestionSocios> {
  const supabase = await createClient();
  const acceso = await obtenerAccesoAdministrativo(
    supabase,
    () => supabase.rpc("acceso_administrativo_bloqueado"),
    { permitirRol: puedeGestionarSocios },
  );

  if (!acceso.permitido) {
    return { ok: false, error: "No autorizado." };
  }

  return { ok: true, supabase, userId: acceso.sesion.userId };
}

/**
 * Autorización centralizada para la gestión de contenido institucional. Exige
 * sesión normal verificada (no de recuperación), rol habilitado para gestionar
 * contenido (`admin_general` o `admin_contenido`) y ausencia de bloqueo
 * administrativo.
 */
export async function requerirGestionContenido(): Promise<ResultadoAccesoGestionContenido> {
  const supabase = await createClient();
  const acceso = await obtenerAccesoAdministrativo(
    supabase,
    () => supabase.rpc("acceso_administrativo_bloqueado"),
    { permitirRol: puedeGestionarContenido },
  );

  if (!acceso.permitido) {
    return { ok: false, error: "No autorizado." };
  }

  return { ok: true, supabase, userId: acceso.sesion.userId };
}
