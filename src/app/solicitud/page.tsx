import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CuentaNoDisponible } from "@/components/layout/cuenta-no-disponible";
import { PersonalShell } from "@/components/layout/personal-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Heading, Text } from "@/components/ui/typography";
import { SolicitudMembresiaForm } from "@/features/socios/solicitud-membresia-form";
import { getCuentaActual } from "@/lib/auth/socio-actual";

export const metadata: Metadata = {
  title: "Solicitar membresía",
};

const PASOS_SOLICITUD = [
  {
    titulo: "Enviás tus datos",
    descripcion: "Completás el formulario con tu información personal.",
  },
  {
    titulo: "Revisión del club",
    descripcion: "La administración revisa tu solicitud mientras tu cuenta personal sigue activa.",
  },
  {
    titulo: "Resolución",
    descripcion: "Una vez aprobada, se habilita tu membresía en el club.",
  },
] as const;

export default async function SolicitudPage() {
  const cuenta = await getCuentaActual();

  if (cuenta.estado === "sin_sesion" || cuenta.estado === "sesion_invalida") {
    redirect("/login");
  }

  if (cuenta.estado === "error") {
    return <CuentaNoDisponible />;
  }

  if (cuenta.estado === "con_socio") {
    redirect("/inicio");
  }

  return (
    <PersonalShell seccionActiva="solicitud" permitirSolicitud>
      <div className="space-y-6 sm:space-y-8">
        <header className="relative overflow-hidden rounded-3xl border border-line bg-surface p-5 shadow-card-sm sm:p-7 lg:p-8">
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-brand-700 via-brand-600 to-brand-500"
          />
          <div className="pl-2 sm:pl-3">
            <Badge>Solicitud de membresía</Badge>
            <Heading as="h1" size="lg" className="mt-4">
              Solicitar membresía
            </Heading>
            <Text tone="muted" className="mt-2 max-w-2xl">
              Completá tus datos personales para enviar tu solicitud. La administración del club va
              a revisarla y tu cuenta personal sigue activa mientras tanto.
            </Text>
          </div>
        </header>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-start">
          <Card>
            <CardHeader>
              <CardTitle>Datos personales</CardTitle>
              <CardDescription>
                Usamos estos datos únicamente para evaluar tu solicitud de socio.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {cuenta.email ? (
                <Alert variant="info">
                  La solicitud se va a asociar a tu cuenta {cuenta.email}.
                </Alert>
              ) : null}
              <SolicitudMembresiaForm />
            </CardContent>
          </Card>

          <aside className="rounded-2xl border border-line bg-surface p-5 shadow-card-sm sm:p-6 lg:sticky lg:top-24">
            <h2 className="font-display text-lg leading-snug font-semibold tracking-tight text-ink">
              Cómo sigue tu solicitud
            </h2>
            <ol className="mt-4 space-y-4">
              {PASOS_SOLICITUD.map((paso, indice) => (
                <li key={paso.titulo} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700"
                  >
                    {indice + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">{paso.titulo}</p>
                    <p className="mt-0.5 text-sm leading-6 text-muted">{paso.descripcion}</p>
                  </div>
                </li>
              ))}
            </ol>
            <ButtonLink href="/inicio" variant="secondary" size="lg" fullWidth className="mt-2">
              Volver a mi cuenta
            </ButtonLink>
          </aside>
        </div>
      </div>
    </PersonalShell>
  );
}
