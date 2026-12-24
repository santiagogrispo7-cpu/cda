import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/layout/auth-shell";
import { Alert } from "@/components/ui/alert";
import { Text } from "@/components/ui/typography";
import { AuthCard } from "@/features/auth/auth-card";
import { LogoutForm } from "@/features/auth/logout-form";
import { RecuperarSolicitudExpirada } from "@/features/socios/recuperar-solicitud-expirada";
import { getSocioActual } from "@/lib/auth/socio-actual";

export const metadata: Metadata = {
  title: "Estado de la solicitud",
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
  const esExpirada = socio.estado === "expirada";
  const titulo = esRechazada
    ? "Solicitud rechazada"
    : esExpirada
      ? "Solicitud expirada"
      : "Solicitud pendiente";
  const descripcion = esRechazada
    ? "Tu solicitud de alta como socio no fue aprobada."
    : esExpirada
      ? "La reserva temporal de tu solicitud venció antes de que un administrador la revisara."
      : "Confirmaste tu correo electrónico. Ahora un administrador tiene que revisar y aprobar tu solicitud.";

  return (
    <AuthShell subtitle="Registro de socios">
      <AuthCard
        title={titulo}
        description={descripcion}
        footer={<LogoutForm destino="/login" />}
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
          ) : esExpirada ? (
            <>
              <Alert variant="info" title="Estado: expirada">
                El plazo para revisar tu solicitud venció y el DNI volvió a quedar disponible.
              </Alert>
              <Text size="sm" tone="muted">
                Si tu correo electrónico ya está confirmado y tu DNI sigue disponible, podés
                recuperar la solicitud para que vuelva a quedar pendiente de revisión.
              </Text>
              <RecuperarSolicitudExpirada />
            </>
          ) : (
            <>
              <Alert variant="info" title="Estado: pendiente">
                Tu cuenta todavía no tiene acceso al portal. Cuando un administrador apruebe tu
                solicitud, vas a poder ingresar al portal de socios.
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
