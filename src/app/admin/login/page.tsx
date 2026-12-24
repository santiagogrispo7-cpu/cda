import type { Metadata } from "next";
import { AuthShell } from "@/components/layout/auth-shell";
import { Alert } from "@/components/ui/alert";
import { TextLink } from "@/components/ui/text-link";
import { Text } from "@/components/ui/typography";
import { AuthCard } from "@/features/auth/auth-card";
import { LoginForm } from "@/features/auth/login-form";

export const metadata: Metadata = {
  title: "Acceso administrativo",
};

type AdminLoginPageProps = {
  searchParams?: Promise<{ "contrasena-actualizada"?: string }>;
};

export default async function AdminLoginPage({ searchParams }: AdminLoginPageProps = {}) {
  const params = searchParams ? await searchParams : {};
  const contrasenaActualizada = params["contrasena-actualizada"] === "1";

  return (
    <AuthShell subtitle="Gestión institucional" footnote="Acceso privado del personal">
      <AuthCard
        title="Acceso administrativo"
        description="Ingresá con tu cuenta de administración general, administración de socios o administración de contenido."
        footer={<TextLink href="/login">Ir al portal de socios</TextLink>}
      >
        <div className="space-y-5">
          {contrasenaActualizada ? (
            <Alert variant="success" title="Contraseña actualizada">
              Tu contraseña se actualizó correctamente. Iniciá sesión con la nueva contraseña.
            </Alert>
          ) : null}
          <LoginForm
            acceso="admin"
            forgotPasswordHref="/recuperar-contrasena?acceso=admin"
            showGoogle={false}
          />
          <Text as="p" size="sm" tone="muted" className="text-center">
            ¿No recibiste el correo de confirmación?{" "}
            <TextLink href="/reenviar-confirmacion?acceso=admin">Reenviar confirmación</TextLink>
          </Text>
        </div>
      </AuthCard>
      <Text size="sm" tone="muted" className="mt-5 text-center">
        Acceso exclusivo para personal autorizado.
      </Text>
    </AuthShell>
  );
}
