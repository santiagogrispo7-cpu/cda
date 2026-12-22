import type { Metadata } from "next";
import { AuthShell } from "@/components/layout/auth-shell";
import { TextLink } from "@/components/ui/text-link";
import { Text } from "@/components/ui/typography";
import { AuthCard } from "@/features/auth/auth-card";
import { LoginForm } from "@/features/auth/login-form";

export const metadata: Metadata = {
  title: "Acceso administrativo",
};

export default function AdminLoginPage() {
  return (
    <AuthShell subtitle="Gestión institucional" footnote="Acceso privado del personal">
      <AuthCard
        title="Acceso administrativo"
        description="Ingresá con tu cuenta de administración, contaduría o secretaría."
        footer={<TextLink href="/login">Ir al portal de socios</TextLink>}
      >
        <LoginForm forgotPasswordHref="/recuperar-contrasena?acceso=admin" showGoogle={false} />
      </AuthCard>
      <Text size="sm" tone="muted" className="mt-5 text-center">
        Acceso exclusivo para personal autorizado.
      </Text>
    </AuthShell>
  );
}
