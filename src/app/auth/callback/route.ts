import { NextResponse, type NextRequest } from "next/server";
import {
  isAllowedRecoveryNextPath,
  type RecoveryNextPath,
} from "@/features/auth/recovery-paths";
import { registrarSesionRecuperacionServidor } from "@/features/auth/recuperacion-sesion/server";
import {
  getSessionIdDeClaims,
  getSesionVerificada,
} from "@/lib/auth/session-security";
import { createClient } from "@/lib/supabase/server";

const otpTypes = ["signup", "email"] as const;

function getErrorMetadata(error: unknown): { status?: number; code?: string } {
  if (typeof error !== "object" || error === null) {
    return {};
  }

  const record = error as Record<string, unknown>;
  return {
    status: typeof record.status === "number" ? record.status : undefined,
    code: typeof record.code === "string" ? record.code : undefined,
  };
}

async function cerrarSesionLocalPorError(
  supabase: Awaited<ReturnType<typeof createClient>>,
  contexto: string,
): Promise<void> {
  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      console.error(contexto, getErrorMetadata(error));
    }
  } catch (error) {
    console.error(contexto, getErrorMetadata(error));
  }
}

function redirectToLogin(request: NextRequest) {
  const url = new URL("/login", request.url);
  url.searchParams.set("error", "confirmacion");
  return NextResponse.redirect(url);
}

function redirectToRecovery(
  request: NextRequest,
  nextPath: RecoveryNextPath | null,
  withError: boolean,
) {
  const destination = nextPath ?? "/restablecer-contrasena";
  const url = new URL(destination, request.url);
  if (withError) {
    url.searchParams.set("error", "recuperacion");
  }
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const rawNext = searchParams.get("next");

  if (rawNext !== null && !isAllowedRecoveryNextPath(rawNext)) {
    return redirectToLogin(request);
  }

  const recoveryNext = rawNext;
  const isRecovery = recoveryNext !== null || type === "recovery";

  if (!code && !tokenHash) {
    return isRecovery
      ? redirectToRecovery(request, recoveryNext, true)
      : redirectToLogin(request);
  }

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return isRecovery
        ? redirectToRecovery(request, recoveryNext, true)
        : redirectToLogin(request);
    }
  } else if (isRecovery) {
    if (!tokenHash || type !== "recovery") {
      return redirectToRecovery(request, recoveryNext, true);
    }

    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: "recovery",
    });
    if (error) {
      return redirectToRecovery(request, recoveryNext, true);
    }

    const sesion = await getSesionVerificada(supabase);
    if (sesion.estado === "invalida" || sesion.estado === "sin_sesion") {
      await cerrarSesionLocalPorError(
        supabase,
        "No se pudo verificar la sesión de recuperación tras validar el token.",
      );
      return redirectToRecovery(request, recoveryNext, true);
    }

    const sessionId = getSessionIdDeClaims(sesion.claims);
    if (!sessionId) {
      await cerrarSesionLocalPorError(
        supabase,
        "La sesión de recuperación no expone un session_id válido; se cierra por seguridad.",
      );
      return redirectToRecovery(request, recoveryNext, true);
    }

    const registro = await registrarSesionRecuperacionServidor({
      userId: sesion.userId,
      sessionId,
    });

    if (!registro.ok) {
      console.error("No se pudo registrar la autorización de recuperación.", {
        tipo: registro.error.tipo,
        codigo: registro.error.tipo === "db" ? registro.error.codigo : undefined,
      });
      await cerrarSesionLocalPorError(
        supabase,
        "No se pudo cerrar la sesión de recuperación tras fallar su registro.",
      );
      return redirectToRecovery(request, recoveryNext, true);
    }
  } else {
    const isValidType = otpTypes.includes(type as (typeof otpTypes)[number]);
    if (!tokenHash || !isValidType) {
      return redirectToLogin(request);
    }

    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as (typeof otpTypes)[number],
    });
    if (error) {
      return redirectToLogin(request);
    }
  }

  if (isRecovery) {
    return redirectToRecovery(request, recoveryNext, false);
  }

  const sesion = await getSesionVerificada(supabase);
  if (sesion.estado !== "normal") {
    return redirectToLogin(request);
  }

  // La confirmación del correo habilita la cuenta personal. Tener o no una
  // solicitud de socio se muestra después en el espacio personal.
  return NextResponse.redirect(new URL("/inicio", request.url));
}
