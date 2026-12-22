import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { estadoSolicitudSchema } from "@/types/socios";
import { createClient } from "@/lib/supabase/server";

const otpTypes = ["signup", "email"] as const;
const estadoSchema = z.object({
  estado: estadoSolicitudSchema,
});

function redirectToLogin(request: NextRequest, error: string) {
  const url = new URL("/login", request.url);
  url.searchParams.set("error", error);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");

  if (!code && !tokenHash) {
    return redirectToLogin(request, "confirmacion");
  }

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return redirectToLogin(request, "confirmacion");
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

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return redirectToLogin(request, "confirmacion");
  }

  const { data: row, error: rowError } = await supabase
    .from("socios")
    .select("estado")
    .eq("user_id", userData.user.id)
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
