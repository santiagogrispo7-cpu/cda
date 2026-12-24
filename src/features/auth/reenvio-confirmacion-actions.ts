"use server";

import { createClient } from "@/lib/supabase/server";
import { esErrorRateLimit, logAuthError } from "./auth-errors";
import { buildConfirmationCallbackUrl } from "./recovery-paths";
import { getSiteOrigin } from "./site-origin";
import {
  extractFieldErrors,
  reenvioConfirmacionSchema,
  type ReenvioConfirmacionField,
  type ReenvioConfirmacionFieldErrors,
} from "./validation";

export type ReenvioConfirmacionResultado =
  | { ok: true; message: string }
  | { ok: false; message: string; fieldErrors?: ReenvioConfirmacionFieldErrors };

const MENSAJE_ENVIADO =
  "Si existe una cuenta pendiente de confirmación con ese correo, te enviamos un nuevo enlace.";
const MENSAJE_RATE_LIMIT = "Demasiados intentos. Esperá unos minutos y volvé a intentar.";

export async function reenviarConfirmacion(
  input: unknown,
): Promise<ReenvioConfirmacionResultado> {
  const parsed = reenvioConfirmacionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: extractFieldErrors<ReenvioConfirmacionField>(parsed.error),
    };
  }

  const supabase = await createClient();
  const origin = await getSiteOrigin();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: parsed.data.email,
    ...(origin ? { options: { emailRedirectTo: buildConfirmationCallbackUrl(origin) } } : {}),
  });

  if (error) {
    if (esErrorRateLimit(error)) {
      return { ok: false, message: MENSAJE_RATE_LIMIT };
    }

    // El reenvío no debe revelar si la cuenta existe o ya está confirmada:
    // se registra metadata segura y se responde igual que ante un envío exitoso.
    logAuthError("Error al reenviar la confirmación de correo.", error);
  }

  return { ok: true, message: MENSAJE_ENVIADO };
}
