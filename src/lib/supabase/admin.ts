import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente administrativo de Supabase para uso exclusivo del servidor.
 * Usa SUPABASE_SERVICE_ROLE_KEY, que nunca debe exponerse al navegador ni
 * llevar el prefijo NEXT_PUBLIC_. Si falta configuración devuelve null para
 * que los flujos que lo requieren fallen de forma segura sin simular éxito.
 */
export function crearClienteSupabaseAdmin(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceRoleKey) {
    return null;
  }

  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
      return null;
    }
    if (parsedUrl.username || parsedUrl.password) {
      return null;
    }

    return createSupabaseClient(url, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });
  } catch {
    return null;
  }
}
