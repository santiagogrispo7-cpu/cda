import { getSiteOrigin } from "@/features/auth/site-origin";
import { crearClienteSupabaseAdmin } from "@/lib/supabase/admin";
import type { BackendRecuperacionAdmin } from "./backend";
import { crearProveedorCorreoRecuperacionAdmin } from "./email-provider";
import {
  consultarRecuperacionAdminServicio,
  restablecerContrasenaAdminServicio,
  solicitarRecuperacionAdminServicio,
  type ResultadoConsultaRecuperacionAdmin,
  type ResultadoRestablecerContrasenaAdmin,
  type ResultadoSolicitudRecuperacionAdmin,
} from "./service";
import { crearBackendSupabaseRecuperacionAdmin } from "./supabase-backend";
import type { ResultadoBackend } from "./backend";

function crearBackendAdministrativo(): BackendRecuperacionAdmin | null {
  const cliente = crearClienteSupabaseAdmin();
  return cliente ? crearBackendSupabaseRecuperacionAdmin(cliente) : null;
}

/**
 * Punto de entrada exclusivo del servidor para solicitar la recuperación
 * administrativa. Usa la service_role solo del lado servidor y un proveedor
 * de correo real; si falta configuración falla de forma segura sin crear el
 * proceso ni bloquear la cuenta.
 */
export async function solicitarRecuperacionAdminServidor(
  email: string,
): Promise<ResultadoSolicitudRecuperacionAdmin> {
  return solicitarRecuperacionAdminServicio(email, {
    backend: crearBackendAdministrativo(),
    proveedorCorreo: crearProveedorCorreoRecuperacionAdmin(),
    obtenerOrigenSitio: getSiteOrigin,
  });
}

export async function consultarTokenRecuperacionAdminServidor(
  token: unknown,
): Promise<ResultadoConsultaRecuperacionAdmin> {
  return consultarRecuperacionAdminServicio(token, {
    backend: crearBackendAdministrativo(),
  });
}

export async function restablecerContrasenaAdminServidor(input: {
  token: string;
  password: string;
}): Promise<ResultadoRestablecerContrasenaAdmin> {
  return restablecerContrasenaAdminServicio(input, {
    backend: crearBackendAdministrativo(),
  });
}

export async function esEmailAdministrativoServidor(
  email: string,
): Promise<ResultadoBackend<boolean>> {
  const backend = crearBackendAdministrativo();
  if (!backend) {
    return { ok: false, error: { tipo: "db" } };
  }
  return backend.esEmailAdministrativo(email);
}
