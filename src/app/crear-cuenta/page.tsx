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
    <AuthShell subtitle="Registro de socios">
      <AuthCard
        title="Crear cuenta de socio"
        description="Registrate en dos pasos. Un administrador del club va a revisar tu solicitud."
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
