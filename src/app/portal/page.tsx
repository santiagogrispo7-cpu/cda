import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CuentaNoDisponible } from "@/components/layout/cuenta-no-disponible";
import { SECCIONES_PORTAL } from "@/components/layout/personal-nav";
import { PersonalShell } from "@/components/layout/personal-shell";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Heading, Text } from "@/components/ui/typography";
import { cn } from "@/lib/cn";
import { getCuentaActual } from "@/lib/auth/socio-actual";

export const metadata: Metadata = {
  title: "Portal de socios",
};

export default async function PortalPage() {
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

  return (
    <PersonalShell seccionActiva="portal" permitirPortal>
      <div className="space-y-6 sm:space-y-8">
        <header className="relative overflow-hidden rounded-3xl border border-line bg-surface p-5 shadow-card-sm sm:p-7 lg:p-8">
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-brand-700 via-brand-600 to-brand-500"
          />
          <div className="pl-2 sm:pl-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Portal de socios</Badge>
              <Badge variant="success" dot>
                Membresía activa
              </Badge>
            </div>
            <Heading as="h1" size="lg" className="mt-4">
              Portal de socios
            </Heading>
            <Text tone="muted" className="mt-2 max-w-2xl">
              Hola, {socio.nombre}. Este es tu espacio privado como socio del Club Deportivo Alsina.
            </Text>
          </div>
        </header>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-start">
          <Card>
            <CardHeader>
              <CardTitle>Tu membresía</CardTitle>
              <CardDescription>Datos de tu vínculo activo con el club.</CardDescription>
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
              <div>
                <Text size="sm" tone="muted">
                  Correo electrónico
                </Text>
                <Text className="font-medium break-all">
                  {socio.email || cuenta.email || "No disponible"}
                </Text>
              </div>
              <div>
                <Text size="sm" tone="muted">
                  Estado de la membresía
                </Text>
                <div className="mt-1">
                  <Badge variant="success" dot>
                    Activa
                  </Badge>
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:flex-wrap">
                <ButtonLink href="/portal/perfil" size="lg" fullWidth className="sm:w-auto">
                  Ver mi perfil
                </ButtonLink>
                <ButtonLink
                  href="/inicio"
                  variant="secondary"
                  size="lg"
                  fullWidth
                  className="sm:w-auto"
                >
                  Volver a mi cuenta
                </ButtonLink>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Secciones del portal</CardTitle>
              <CardDescription>
                Tu perfil ya está disponible. Las demás secciones se van a habilitar en las próximas
                etapas.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-3 sm:grid-cols-2">
                {SECCIONES_PORTAL.map((seccion) => (
                  <li key={seccion.id} className="min-w-0">
                    <div
                      className={cn(
                        "flex h-full flex-col gap-3 rounded-xl border p-4",
                        seccion.disponible
                          ? "border-brand-600/20 bg-brand-50/60"
                          : "border-line bg-background",
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <Heading as="h3" size="md" className="text-base leading-snug">
                          {seccion.label}
                        </Heading>
                        {seccion.disponible ? (
                          <Badge variant="success" dot>
                            Disponible
                          </Badge>
                        ) : (
                          <Badge variant="neutral">Próximamente</Badge>
                        )}
                      </div>
                      <Text size="sm" tone="muted" className="flex-1">
                        {seccion.descripcion}
                      </Text>
                      {seccion.disponible ? (
                        <ButtonLink
                          href={seccion.href}
                          variant="secondary"
                          size="sm"
                          className="w-full sm:w-auto sm:self-start"
                        >
                          Abrir
                        </ButtonLink>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </PersonalShell>
  );
}
