import { headers } from "next/headers";

function normalizeOrigin(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;

  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    if (url.username || url.password) return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

/**
 * Devuelve el origen público del sitio para construir URLs de redirección de Auth.
 * Prioriza `NEXT_PUBLIC_SITE_URL` y, si no está configurado, usa los headers del request.
 */
export async function getSiteOrigin(): Promise<string | undefined> {
  const configured = normalizeOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  if (configured) return configured;

  const requestHeaders = await headers();
  const origin = normalizeOrigin(requestHeaders.get("origin") ?? undefined);
  if (origin) return origin;

  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  if (!host) return undefined;

  const forwardedProto = requestHeaders.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProto === "https" ? "https" : "http";
  return normalizeOrigin(`${protocol}://${host}`);
}
