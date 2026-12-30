import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CuentaNoDisponible } from "@/components/layout/cuenta-no-disponible";
import { PersonalShell } from "@/components/layout/personal-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Heading, Text } from "@/components/ui/typography";
import { getCuentaActual } from "@/lib/auth/socio-actual";
import { formatearFechaHora } from "@/lib/formatting/fecha";

export const metadata: Metadata = {
  title: "Mi perfil",
};

export default async function PerfilPage() {
  const cuenta = await getCuentaActual();

  if (cuenta.estado === "sin_sesion" || cuenta.estado === "sesion_invalida") {
    redirect("/login");
  }

  if (cuenta.estado === "error") {
    return <CuentaNoDisponible />;
  }

  if (cuenta.estado !== "con_socio") {
    redirect("/inicio");
  }

  const { socio } = cuenta;

  if (socio.estado !== "aprobada" || socio.membresia_estado !== "activa") {
    redirect("/inicio");
  }

  const email = socio.email || cuenta.email || "No disponible";

  return (
    <PersonalShell seccionActiva="perfil" permitirPortal>
      <div className="space-y-6 sm:space-y-8">
        <header className="relative overflow-hidden rounded-3xl border border-line bg-surface p-5 shadow-card-sm sm:p-7 lg:p-8">
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-brand-700 via-brand-600 to-brand-500"
          />
          <div className="pl-2 sm:pl-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Mi perfil</Badge>
              <Badge variant="neutral">Solo lectura</Badge>
            </div>
            <Heading as="h1" size="lg" className="mt-4">
              Mi perfil
            </Heading>
            <Text tone="muted" className="mt-2 max-w-2xl">
              Tus datos personales registrados en tu cuenta de socio del Club Deportivo Alsina.
            </Text>
          </div>
        </header>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-start">
          <Card>
            <CardHeader>
              <CardTitle>Datos personales</CardTitle>
              <CardDescription>Información asociada a tu membresía en el club.</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-5 sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className="text-sm text-muted">Nombre</dt>
                  <dd className="mt-1 font-medium break-words text-ink">
                    {socio.nombre || "No disponible"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-sm text-muted">Apellido</dt>
                  <dd className="mt-1 font-medium break-words text-ink">
                    {socio.apellido || "No disponible"}
                  </dd>
                </div>
                <div className="min-w-0 sm:col-span-2">
                  <dt className="text-sm text-muted">Correo electrónico</dt>
                  <dd className="mt-1 font-medium break-all text-ink">{email}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-sm text-muted">Estado de la membresía</dt>
                  <dd className="mt-1">
                    <Badge variant="success" dot>
                      Membresía activa
                    </Badge>
                  </dd>
                </div>
                {socio.confirmado_en ? (
                  <div className="min-w-0">
                    <dt className="text-sm text-muted">Fecha de confirmación</dt>
                    <dd className="mt-1 font-medium text-ink">
                      {formatearFechaHora(socio.confirmado_en)}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Edición de datos</CardTitle>
              <CardDescription>
                La actualización de tu perfil se va a habilitar en una próxima etapa.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Alert variant="info">
                La edición de datos personales todavía no está habilitada. Si necesitás corregir
                algún dato, comunicate con la administración del club.
              </Alert>
              <Text size="sm" tone="muted">
                Esta sección muestra únicamente los datos de tu propia cuenta.
              </Text>
              <ButtonLink
                href="/portal"
                variant="secondary"
                size="lg"
                fullWidth
                className="sm:w-auto"
              >
                Volver al portal
              </ButtonLink>
            </CardContent>
          </Card>
        </div>
      </div>
    </PersonalShell>
  );
}
