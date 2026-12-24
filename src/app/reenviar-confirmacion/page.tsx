import type { Metadata } from "next";
import { AuthShell } from "@/components/layout/auth-shell";
import { TextLink } from "@/components/ui/text-link";
import { AuthCard } from "@/features/auth/auth-card";
import { ResendConfirmationForm } from "@/features/auth/resend-confirmation-form";

export const metadata: Metadata = {
  title: "Reenviar confirmación",
};

type ResendConfirmationPageProps = {
  searchParams?: Promise<{ acceso?: string }>;
};

export default async function ResendConfirmationPage({
  searchParams,
}: ResendConfirmationPageProps = {}) {
  const params = searchParams ? await searchParams : {};
  const isAdmin = params.acceso === "admin";
  const loginHref = isAdmin ? "/admin/login" : "/login";

  return (
    <AuthShell
      subtitle={isAdmin ? "Gestión institucional" : "Portal de socios"}
      footnote={isAdmin ? "Acceso privado del personal" : "Cuenta personal"}
    >
      <AuthCard
        title="Reenviar confirmación de correo"
        description="Ingresá el correo con el que te registraste y, si la cuenta está pendiente de confirmación, te enviamos un enlace nuevo."
        footer={<TextLink href={loginHref}>Volver a iniciar sesión</TextLink>}
      >
        <ResendConfirmationForm />
      </AuthCard>
    </AuthShell>
  );
}
