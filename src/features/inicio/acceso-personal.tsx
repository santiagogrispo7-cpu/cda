import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Text } from "@/components/ui/typography";
import { PanelMembresia } from "@/features/socios/panel-membresia";
import type { SocioActual } from "@/lib/auth/socio-actual";
import { EncabezadoSeccion } from "./encabezado-seccion";

export type CuentaAccesoPersonal =
  | { estado: "personal"; email: string | null }
  | { estado: "con_socio"; email: string; socio: SocioActual };

/**
 * Accesos al espacio personal según el estado de la cuenta. Reutiliza el panel
 * de membresía y solicitud existente para no duplicar reglas ni mensajes.
 */
export function AccesoPersonal({ cuenta }: { cuenta: CuentaAccesoPersonal }) {
  return (
    <section
      id="acceso-personal"
      aria-labelledby="acceso-personal-titulo"
      className="scroll-mt-24 space-y-5"
    >
      <EncabezadoSeccion
        id="acceso-personal-titulo"
        eyebrow="Tu cuenta"
        titulo="Tu espacio personal"
        descripcion="Consultá tus datos de acceso y el estado de tu solicitud o membresía."
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>Cuenta personal</CardTitle>
              <Badge variant="success" dot>
                Cuenta activa
              </Badge>
            </div>
            <CardDescription>Datos de acceso a tu cuenta.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Text size="sm" tone="muted">
                Correo electrónico
              </Text>
              <Text className="font-medium break-all">{cuenta.email ?? "No disponible"}</Text>
            </div>
            <Text size="sm" tone="muted">
              Tu cuenta personal es tu acceso al sitio del club. La solicitud de membresía y el
              estado de tu membresía se gestionan por separado.
            </Text>
          </CardContent>
        </Card>

        {cuenta.estado === "personal" ? (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Solicitud de membresía</CardTitle>
                <Badge variant="neutral" dot>
                  Sin solicitud
                </Badge>
              </div>
              <CardDescription>
                Todavía no enviaste una solicitud para asociarte al club.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Text size="sm" tone="muted">
                Podés usar tu cuenta personal y, si querés asociarte, enviar una solicitud de
                membresía. La administración del club va a revisarla y, una vez aprobada, se
                habilita tu membresía.
              </Text>
              <ButtonLink href="/solicitud" size="lg" fullWidth className="sm:w-auto">
                Solicitar membresía
              </ButtonLink>
            </CardContent>
          </Card>
        ) : (
          <PanelMembresia socio={cuenta.socio} />
        )}
      </div>
    </section>
  );
}
