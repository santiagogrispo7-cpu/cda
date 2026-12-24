import type { Metadata } from "next";
import { AuthShell } from "@/components/layout/auth-shell";
import { Alert } from "@/components/ui/alert";
import { TextLink } from "@/components/ui/text-link";
import { Text } from "@/components/ui/typography";
import { AuthCard } from "@/features/auth/auth-card";
import { LoginForm } from "@/features/auth/login-form";

export const metadata: Metadata = {
  title: "Iniciar sesión",
};

type LoginPageProps = {
  searchParams?: Promise<{ error?: string; "contrasena-actualizada"?: string }>;
};

function getCallbackErrorMessage(error: string | undefined) {
  if (error === "confirmacion") {
    return {
      title: "No pudimos confirmar tu correo",
      message:
        "El enlace de confirmación no es válido o venció. Volvé a crear tu cuenta para recibir uno nuevo.",
    };
  }

  if (error === "registro") {
    return {
      title: "No encontramos tu solicitud",
      message:
        "Confirmamos tu correo, pero no encontramos tu solicitud de socio. Comunicate con la administración del club.",
    };
  }

  return null;
}

export default async function LoginPage({ searchParams }: LoginPageProps = {}) {
  const params = searchParams ? await searchParams : {};
  const callbackError = getCallbackErrorMessage(params.error);
  const contrasenaActualizada = params["contrasena-actualizada"] === "1";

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
        <div className="space-y-5">
          {callbackError ? (
            <Alert variant="error" title={callbackError.title}>
              {callbackError.message}
            </Alert>
          ) : null}
          {contrasenaActualizada ? (
            <Alert variant="success" title="Contraseña actualizada">
              Tu contraseña se actualizó correctamente. Iniciá sesión con la nueva contraseña.
            </Alert>
          ) : null}
          <LoginForm />
          <Text as="p" size="sm" tone="muted" className="text-center">
            ¿No recibiste el correo de confirmación?{" "}
            <TextLink href="/reenviar-confirmacion">Reenviar confirmación</TextLink>
          </Text>
        </div>
      </AuthCard>
      <Text size="sm" tone="muted" className="mt-5 text-center">
        ¿Sos parte del personal del club?{" "}
        <TextLink href="/admin/login">Acceso administrativo</TextLink>
      </Text>
    </AuthShell>
  );
}
