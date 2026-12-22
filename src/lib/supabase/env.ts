type SupabaseEnv = {
  url: string;
  publishableKey: string;
};

/**
 * Lee y valida las variables públicas de Supabase.
 * Falla de forma explícita si faltan, sin exponer valores en mensajes ni logs.
 */
export function getSupabaseEnv(): SupabaseEnv {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

  if (!url) {
    throw new Error("Falta configurar NEXT_PUBLIC_SUPABASE_URL.");
  }

  if (!publishableKey) {
    throw new Error("Falta configurar NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
  }

  return { url, publishableKey };
}
