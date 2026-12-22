import type { Metadata } from "next";
import { AuthShell } from "@/components/layout/auth-shell";
import { TextLink } from "@/components/ui/text-link";
import { Text } from "@/components/ui/typography";
import { AuthCard } from "@/features/auth/auth-card";
import { LoginForm } from "@/features/auth/login-form";

export const metadata: Metadata = {
  title: "Iniciar sesión",
};

export default function LoginPage() {
  return (
    <AuthShell subtitle="Portal de socios" footnote="Cuenta personal">
      <AuthCard
        title="Iniciar sesión"
        description="Ingresá a tu cuenta de socio con tu correo electrónico y contraseña."
        footer={
          <>
            ¿Todavía no tenés cuenta? <TextLink href="/crear-cuenta">Crear cuenta</TextLink>
          </>
        }
      >
        <LoginForm redirectTo="/inicio" />
      </AuthCard>
      <Text size="sm" tone="muted" className="mt-5 text-center">
        ¿Sos parte del personal del club?{" "}
        <TextLink href="/admin/login">Acceso administrativo</TextLink>
      </Text>
    </AuthShell>
  );
}
