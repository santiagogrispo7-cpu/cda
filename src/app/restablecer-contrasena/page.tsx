import type { Metadata } from "next";
import { AuthShell } from "@/components/layout/auth-shell";
import { TextLink } from "@/components/ui/text-link";
import { AuthCard } from "@/features/auth/auth-card";
import { ResetPasswordForm } from "@/features/auth/reset-password-form";

export const metadata: Metadata = {
  title: "Establecer nueva contraseña",
};

type ResetPasswordPageProps = {
  searchParams: Promise<{ acceso?: string }>;
};

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const { acceso } = await searchParams;
  const isAdmin = acceso === "admin";
  const loginHref = isAdmin ? "/admin/login" : "/login";

  return (
    <AuthShell
      subtitle={isAdmin ? "Gestión institucional" : "Portal de socios"}
      footnote={isAdmin ? "Acceso privado del personal" : "Cuenta personal"}
    >
      <AuthCard
        title="Establecer nueva contraseña"
        description="Ingresá y confirmá tu nueva contraseña para completar la recuperación."
        footer={<TextLink href={loginHref}>Volver a iniciar sesión</TextLink>}
      >
        <ResetPasswordForm />
      </AuthCard>
    </AuthShell>
  );
}
