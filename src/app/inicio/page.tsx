import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ClubBrand } from "@/components/layout/club-brand";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextLink } from "@/components/ui/text-link";
import { Heading, Text } from "@/components/ui/typography";
import { getSocioActual } from "@/lib/auth/socio-actual";

export const metadata: Metadata = {
  title: "Inicio",
};

export default async function InicioPage() {
  const socio = await getSocioActual();

  if (!socio) {
    redirect("/login");
  }

  if (socio.estado !== "aprobada") {
    redirect("/solicitud-pendiente");
  }

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <ClubBrand tone="default" />
          <TextLink href="/login" className="text-sm">
            Cerrar sesión
          </TextLink>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-10 sm:px-8 lg:py-14">
        <Badge>Portal de socios</Badge>
        <Heading as="h1" size="lg" className="mt-4">
          Inicio
        </Heading>
        <Text tone="muted" className="mt-2 max-w-xl">
          Sesión iniciada. Ya estás dentro de la app.
        </Text>

        <Card className="mt-8">
          <CardHeader>
            <CardTitle>Bienvenido/a al portal</CardTitle>
            <CardDescription>
              Las secciones de la app se van a habilitar en las próximas etapas.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Text size="sm" tone="muted">
              Desde acá vas a poder consultar tus cuotas, tus pagos y la información de tu cuenta.
            </Text>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
