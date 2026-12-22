import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/layout/auth-shell";
import { Alert } from "@/components/ui/alert";
import { TextLink } from "@/components/ui/text-link";
import { Text } from "@/components/ui/typography";
import { AuthCard } from "@/features/auth/auth-card";
import { getSocioActual } from "@/lib/auth/socio-actual";

export const metadata: Metadata = {
  title: "Solicitud pendiente",
};

export default async function SolicitudPendientePage() {
  const socio = await getSocioActual();

  if (!socio) {
    redirect("/login");
  }

  if (socio.estado === "aprobada") {
    redirect("/inicio");
  }

  const esRechazada = socio.estado === "rechazada";

  return (
    <AuthShell subtitle="Registro de socios">
      <AuthCard
        title={esRechazada ? "Solicitud rechazada" : "Solicitud pendiente"}
        description={
          esRechazada
            ? "Tu solicitud de alta como socio no fue aprobada."
            : "Confirmaste tu correo electrónico. Ahora un administrador tiene que revisar y aprobar tu solicitud."
        }
        footer={
          <>
            <TextLink href="/login">Volver al inicio de sesión</TextLink>
          </>
        }
      >
        <div className="space-y-4">
          {esRechazada ? (
            <>
              <Alert variant="error" title="Estado: rechazada">
                {socio.motivo_rechazo
                  ? `Motivo: ${socio.motivo_rechazo}`
                  : "No se indicó un motivo. Consultá con la administración del club."}
              </Alert>
              <Text size="sm" tone="muted">
                Si creés que fue un error, comunicate con la administración del club.
              </Text>
            </>
          ) : (
            <>
              <Alert variant="info" title="Estado: pendiente">
                Tu cuenta todavía no tiene acceso al portal. Cuando un administrador apruebe tu
                solicitud, vas a poder iniciar sesión.
              </Alert>
              <Text size="sm" tone="muted">
                Mientras la solicitud está pendiente no podés acceder a información privada del
                club.
              </Text>
            </>
          )}
        </div>
      </AuthCard>
    </AuthShell>
  );
}
