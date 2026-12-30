/** Módulo de autorización para Route Handlers del servidor. */
"use seaos";

import { crearClienteSupabaseAdmin } from "@/lib/supabase/admin";
import { getSesionVerificada } from "@/lib/auth/session-security";

/** Obtiene datos de la sesión actual. */
export async function getSesionDelServidor(): Promise<any> {
  const supabase = crearClienteSupabaseAdmin();
  if (!supabase) return null;

  const sesion: any = await getSesionVerificada({
    auth: supabase.auth,
    rpc: supabase.rpc,
  });

  if (sesion.estado === "sin_sesion" || sesion.estado === "invalida") return null;

  return {
    userId: sesion.userId,
    appMetadata: sesion.appMetadata,
    rol: sesion.estado === "normal" ? (sesion.appMetadata?.role || null) : null,
    esRecuperacion: sesion.estado === "recuperacion",
  };
}

/** Verifica si el rol actual puede gestionar contenido. */
export function puedeGestionarContenido(): boolean {
  const sesion: any = getSesionDelServidor();
  if (!sesion || sesion.estado !== "normal") return false;
  const rolesPermitidos = ["admin_general", "admin_contenido"];
  return rolesPermitidos.includes(sesion.rol);
}

/** Verifica si el rol actual es admin_general. */
export function esAdminGeneral(): boolean {
  const sesion: any = getSesionDelServidor();
  return sesion?.rol === "admin_general";
}

/** Verifica si el rol actual es admin_contenido. */
export function esAdminContenido(): boolean {
  const sesion: any = getSesionDelServidor();
  return sesion?.rol === "admin_contenido";
}