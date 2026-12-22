import type { Metadata } from "next";
import { AuthShell } from "@/components/layout/auth-shell";
import { TextLink } from "@/components/ui/text-link";
import { AuthCard } from "@/features/auth/auth-card";
import { ForgotPasswordForm } from "@/features/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Recuperar contraseña",
};

type ForgotPasswordPageProps = {
  searchParams: Promise<{ acceso?: string }>;
};

export default async function ForgotPasswordPage({ searchParams }: ForgotPasswordPageProps) {
  const { acceso } = await searchParams;
  const isAdmin = acceso === "admin";
  const loginHref = isAdmin ? "/admin/login" : "/login";
  const resetHref = isAdmin ? "/restablecer-contrasena?acceso=admin" : "/restablecer-contrasena";

  return (
    <AuthShell
      subtitle={isAdmin ? "Gestión institucional" : "Portal de socios"}
      footnote={isAdmin ? "Acceso privado del personal" : "Cuenta personal"}
    >
      <AuthCard
        title="Recuperar contraseña"
        description="Ingresá tu correo electrónico y te enviaremos un enlace para restablecer tu contraseña."
        footer={<TextLink href={loginHref}>Volver a iniciar sesión</TextLink>}
      >
        <ForgotPasswordForm resetHref={resetHref} />
      </AuthCard>
    </AuthShell>
  );
}
