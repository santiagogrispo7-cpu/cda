import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { estadoSolicitudSchema } from "@/types/socios";
import {
  isAllowedRecoveryNextPath,
  type RecoveryNextPath,
} from "@/features/auth/recovery-paths";
import { getSesionVerificada } from "@/lib/auth/session-security";
import { createClient } from "@/lib/supabase/server";

const otpTypes = ["signup", "email"] as const;
const estadoSchema = z.object({
  estado: estadoSolicitudSchema,
});

function redirectToLogin(request: NextRequest, error: "confirmacion" | "registro") {
  const url = new URL("/login", request.url);
  url.searchParams.set("error", error);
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
    return redirectToLogin(request, "confirmacion");
  }

  const recoveryNext = rawNext;
  const isRecovery = recoveryNext !== null || type === "recovery";

  if (!code && !tokenHash) {
    return isRecovery
      ? redirectToRecovery(request, recoveryNext, true)
      : redirectToLogin(request, "confirmacion");
  }

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return isRecovery
        ? redirectToRecovery(request, recoveryNext, true)
        : redirectToLogin(request, "confirmacion");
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
  } else {
    const isValidType = otpTypes.includes(type as (typeof otpTypes)[number]);
    if (!tokenHash || !isValidType) {
      return redirectToLogin(request, "confirmacion");
    }

    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as (typeof otpTypes)[number],
    });
    if (error) {
      return redirectToLogin(request, "confirmacion");
    }
  }

  if (isRecovery) {
    return redirectToRecovery(request, recoveryNext, false);
  }

  const sesion = await getSesionVerificada(supabase);
  if (sesion.estado !== "normal") {
    return redirectToLogin(request, "confirmacion");
  }

  const { data: row, error: rowError } = await supabase
    .from("socios")
    .select("estado")
    .eq("user_id", sesion.userId)
    .maybeSingle();

  if (rowError || !row) {
    return redirectToLogin(request, "registro");
  }

  const parsed = estadoSchema.safeParse(row);
  if (!parsed.success) {
    return redirectToLogin(request, "registro");
  }

  if (parsed.data.estado === "aprobada") {
    return NextResponse.redirect(new URL("/inicio", request.url));
  }

  return NextResponse.redirect(new URL("/solicitud-pendiente", request.url));
}
