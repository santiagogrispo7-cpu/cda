import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSesionVerificada } from "@/lib/auth/session-security";
import { getSupabaseEnv } from "./env";

const RECOVERY_ALLOWED_PATHS = new Set(["/auth/callback", "/restablecer-contrasena"]);
// `/inicio` es público: solo se protegen las rutas privadas del espacio personal.
const PERSONAL_PROTECTED_ROUTES = ["/solicitud", "/solicitud-pendiente", "/portal"] as const;

/**
 * Coincidencia segura por segmento: protege la ruta exacta y sus subrutas
 * (`/portal`, `/portal/perfil`, etc.) sin afectar prefijos similares como
 * `/portal-otro`.
 */
function esRutaPersonalProtegida(pathname: string): boolean {
  return PERSONAL_PROTECTED_ROUTES.some(
    (ruta) => pathname === ruta || pathname.startsWith(`${ruta}/`),
  );
}

function redirectPreservingCookies(url: URL, source: NextResponse): NextResponse {
  const redirectResponse = NextResponse.redirect(url);

  for (const cookie of source.cookies.getAll()) {
    redirectResponse.cookies.set(cookie);
  }

  source.headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") return;
    redirectResponse.headers.set(key, value);
  });

  return redirectResponse;
}

/**
 * Refresca la sesión de Supabase en cada request, propaga las cookies
 * actualizadas y bloquea accesos de sesiones de recuperación o con AMR
 * inválida antes de llegar a las páginas protegidas.
 */
export async function updateSession(request: NextRequest) {
  const { url, publishableKey } = getSupabaseEnv();

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options),
        );
        Object.entries(headers).forEach(([key, value]) => supabaseResponse.headers.set(key, value));
      },
    },
  });

  // No ejecutar código entre createServerClient y getClaims().
  const sesion = await getSesionVerificada(supabase);
  const { pathname } = request.nextUrl;

  if (sesion.estado === "recuperacion") {
    if (!RECOVERY_ALLOWED_PATHS.has(pathname)) {
      return redirectPreservingCookies(
        new URL("/restablecer-contrasena", request.url),
        supabaseResponse,
      );
    }

    return supabaseResponse;
  }

  if (sesion.estado === "invalida") {
    if (pathname === "/admin/solicitudes") {
      return redirectPreservingCookies(new URL("/admin/login", request.url), supabaseResponse);
    }

    if (esRutaPersonalProtegida(pathname)) {
      return redirectPreservingCookies(new URL("/login", request.url), supabaseResponse);
    }
  }

  return supabaseResponse;
}
