import type { Metadata } from "next";
import { AuthShell } from "@/components/layout/auth-shell";
import { Alert } from "@/components/ui/alert";
import { TextLink } from "@/components/ui/text-link";
import { AuthCard } from "@/features/auth/auth-card";
import { MENSAJE_ENLACE_ADMIN_INVALIDO } from "@/features/auth/admin-recovery/messages";
import { ResetPasswordAdminForm } from "@/features/auth/admin-recovery/reset-password-admin-form";
import { consultarTokenRecuperacionAdminServidor } from "@/features/auth/admin-recovery/server";

export const metadata: Metadata = {
  title: "Restablecer contraseña administrativa",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type RestablecerContrasenaAdminPageProps = {
  searchParams: Promise<{ token?: string | string[] }>;
};

const RECOVERY_HREF = "/recuperar-contrasena?acceso=admin";

export default async function RestablecerContrasenaAdminPage({
  searchParams,
}: RestablecerContrasenaAdminPageProps) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : undefined;
  const consulta = await consultarTokenRecuperacionAdminServidor(token);
  const tokenValido = consulta.valido && typeof token === "string";

  return (
    <AuthShell subtitle="Gestión institucional" footnote="Acceso privado del personal">
      <AuthCard
        title="Restablecer contraseña administrativa"
        description={
          tokenValido
            ? "Ingresá y confirmá tu nueva contraseña para completar la recuperación administrativa."
            : "El enlace de recuperación administrativa debe estar activo para establecer una contraseña nueva."
        }
        footer={<TextLink href="/admin/login">Volver a iniciar sesión</TextLink>}
      >
        <div className="space-y-5">
          {tokenValido ? (
            <ResetPasswordAdminForm token={token} />
          ) : (
            <Alert variant="error" title="Enlace inválido">
              {MENSAJE_ENLACE_ADMIN_INVALIDO}{" "}
              <TextLink href={RECOVERY_HREF}>Solicitar un nuevo enlace</TextLink>.
            </Alert>
          )}
        </div>
      </AuthCard>
    </AuthShell>
  );
}
