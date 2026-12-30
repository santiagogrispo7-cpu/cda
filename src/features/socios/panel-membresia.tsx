import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Text } from "@/components/ui/typography";
import type { SocioActual } from "@/lib/auth/socio-actual";
import type { EstadoMembresia } from "@/types/socios";
import { RecuperarSolicitudExpirada } from "./recuperar-solicitud-expirada";

const membresiaBadge: Record<
  EstadoMembresia,
  { label: string; variant: BadgeVariant; description: string }
> = {
  activa: {
    label: "Membresía activa",
    variant: "success",
    description: "Tu membresía está activa. Podés ingresar al portal de socios.",
  },
  inactiva: {
    label: "Membresía inactiva",
    variant: "warning",
    description:
      "Tu membresía está inactiva. Tu cuenta personal sigue activa, pero por el momento no tenés acceso a los beneficios ni al portal de socios.",
  },
  baja: {
    label: "Membresía dada de baja",
    variant: "danger",
    description:
      "Tu membresía fue dada de baja. Tu cuenta personal sigue activa, pero no tenés acceso a los beneficios ni al portal de socios.",
  },
};

function PanelSolicitud({ socio }: { socio: SocioActual }) {
  if (socio.estado === "rechazada") {
    return (
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Solicitud de membresía</CardTitle>
            <Badge variant="danger" dot>
              Solicitud rechazada
            </Badge>
          </div>
          <CardDescription>Tu solicitud de alta como socio no fue aprobada.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert variant="error" title="Estado: rechazada">
            {socio.motivo_rechazo
              ? `Motivo: ${socio.motivo_rechazo}`
              : "No se indicó un motivo. Consultá con la administración del club."}
          </Alert>
          <Text size="sm" tone="muted">
            Si creés que fue un error, comunicate con la administración del club. Tu cuenta
            personal sigue activa.
          </Text>
        </CardContent>
      </Card>
    );
  }

  if (socio.estado === "expirada") {
    return (
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Solicitud de membresía</CardTitle>
            <Badge variant="neutral" dot>
              Solicitud expirada
            </Badge>
          </div>
          <CardDescription>
            La reserva temporal de tu solicitud venció antes de que un administrador la
            revisara.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert variant="info" title="Estado: expirada">
            El plazo para revisar tu solicitud venció y el DNI volvió a quedar disponible.
          </Alert>
          <Text size="sm" tone="muted">
            Si tu correo electrónico ya está confirmado y tu DNI sigue disponible, podés
            recuperar la solicitud para que vuelva a quedar pendiente de revisión.
          </Text>
          <RecuperarSolicitudExpirada />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Solicitud de membresía</CardTitle>
          <Badge variant="warning" dot>
            Solicitud pendiente
          </Badge>
        </div>
        <CardDescription>
          Confirmaste tu correo electrónico. Ahora un administrador tiene que revisar y
          aprobar tu solicitud.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert variant="info" title="Estado: pendiente">
          Tu solicitud está pendiente de revisión por la administración del club.
        </Alert>
        <Text size="sm" tone="muted">
          Mientras la solicitud está pendiente no tenés acceso a beneficios ni a información
          privada de socios. Tu cuenta personal sigue activa.
        </Text>
      </CardContent>
    </Card>
  );
}

export function PanelMembresia({ socio }: { socio: SocioActual }) {
  if (socio.estado !== "aprobada") {
    return <PanelSolicitud socio={socio} />;
  }

  const membresia = socio.membresia_estado;

  if (!membresia) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Membresía</CardTitle>
          <CardDescription>
            No pudimos determinar el estado actual de tu membresía. Comunicate con la
            administración del club.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const estado = membresiaBadge[membresia];
  const esActiva = membresia === "activa";

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Membresía</CardTitle>
          <Badge variant={estado.variant} dot>
            {estado.label}
          </Badge>
        </div>
        <CardDescription>{estado.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Text size="sm" tone="muted">
            Socio
          </Text>
          <Text className="font-medium">
            {socio.nombre} {socio.apellido}
          </Text>
        </div>
        {esActiva ? (
          <ButtonLink href="/portal" size="lg" fullWidth className="sm:w-auto">
            Entrar al portal de socios
          </ButtonLink>
        ) : null}
      </CardContent>
    </Card>
  );
}
