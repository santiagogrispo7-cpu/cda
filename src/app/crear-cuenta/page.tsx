import type { Metadata } from "next";
import { AuthShell } from "@/components/layout/auth-shell";
import { TextLink } from "@/components/ui/text-link";
import { AuthCard } from "@/features/auth/auth-card";
import { CreateAccountForm } from "@/features/auth/create-account-form";

export const metadata: Metadata = {
  title: "Crear cuenta",
};

export default function CreateAccountPage() {
  return (
    <AuthShell subtitle="Cuenta personal">
      <AuthCard
        title="Crear cuenta"
        description="Creá tu cuenta personal para ingresar al sitio del club. Si querés asociarte, después vas a poder enviar tu solicitud de membresía."
        footer={
          <>
            ¿Ya tenés cuenta? <TextLink href="/login">Iniciar sesión</TextLink>
          </>
        }
      >
        <CreateAccountForm />
      </AuthCard>
    </AuthShell>
  );
}
