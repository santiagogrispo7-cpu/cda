import type { Metadata } from "next";
import { AuthShell } from "@/components/layout/auth-shell";
import { Alert } from "@/components/ui/alert";
import { TextLink } from "@/components/ui/text-link";
import { AuthCard } from "@/features/auth/auth-card";
import { ResetPasswordForm } from "@/features/auth/reset-password-form";
import { getSesionVerificada } from "@/lib/auth/session-security";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Establecer nueva contraseña",
};

type ResetPasswordPageProps = {
  searchParams: Promise<{ acceso?: string; error?: string }>;
};

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const { acceso, error } = await searchParams;
  const supabase = await createClient();
  const sesion = await getSesionVerificada(supabase);
  const esSesionDeRecuperacion = sesion.estado === "recuperacion";
  const isAdmin = acceso === "admin";

  // Defensa de UI: una sesión de recuperación nativa de una cuenta
  // administrativa no debe mostrar el formulario nativo. La acción del servidor
  // sigue siendo la barrera principal.
  const rolSesion =
    sesion.estado === "recuperacion"
      ? (sesion.appMetadata.role as string | undefined)
      : undefined;
  const esSesionRecuperacionAdmin =
    esSesionDeRecuperacion &&
    typeof rolSesion === "string" &&
    (rolSesion === "admin_general" ||
      rolSesion === "admin_socios" ||
      rolSesion === "admin_contenido");

  const loginHref = isAdmin ? "/admin/login" : "/login";
  const recoveryHref = isAdmin ? "/recuperar-contrasena?acceso=admin" : "/recuperar-contrasena";

  return (
    <AuthShell
      subtitle={isAdmin ? "Gestión institucional" : "Portal de socios"}
      footnote={isAdmin ? "Acceso privado del personal" : "Cuenta personal"}
    >
      <AuthCard
        title="Establecer nueva contraseña"
        description={
          esSesionDeRecuperacion && !esSesionRecuperacionAdmin
            ? "Ingresá y confirmá tu nueva contraseña para completar la recuperación."
            : "El enlace de recuperación debe estar activo para establecer una contraseña nueva."
        }
        footer={<TextLink href={loginHref}>Volver a iniciar sesión</TextLink>}
      >
        <div className="space-y-5">
          {esSesionDeRecuperacion && !esSesionRecuperacionAdmin ? (
            <>
              {error === "recuperacion" ? (
                <Alert variant="error" title="Enlace inválido">
                  El enlace para restablecer la contraseña venció o no es válido. Pedí uno nuevo.
                </Alert>
              ) : null}
              <ResetPasswordForm forgotPasswordHref={recoveryHref} />
            </>
          ) : (
            <Alert variant="error" title="Enlace inválido">
              El enlace para restablecer la contraseña venció o no es válido. Pedí uno nuevo.{" "}
              <TextLink href={recoveryHref}>Solicitar un nuevo enlace</TextLink>.
            </Alert>
          )}
        </div>
      </AuthCard>
    </AuthShell>
  );
}
