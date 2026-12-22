import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ClubBrand } from "@/components/layout/club-brand";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Heading, Text } from "@/components/ui/typography";
import { AdminSolicitudActions } from "@/features/usuarios/admin-solicitud-actions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Solicitudes pendientes",
};

const solicitudesSchema = z.array(
  z.object({
    id: z.string(),
    nombre: z.string(),
    apellido: z.string(),
    dni: z.string(),
    email: z.string(),
    telefono: z.string(),
    fecha_nacimiento: z.string(),
  }),
);

function formatFecha(value: string): string {
  const [year, month, day] = value.split("-");
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}

export default async function AdminSolicitudesPage() {
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();

  if (userError || userData.user?.app_metadata?.role !== "admin") {
    redirect("/admin/login");
  }

  const { data, error } = await supabase
    .from("socios")
    .select("id, nombre, apellido, dni, email, telefono, fecha_nacimiento")
    .eq("estado", "pendiente")
    .order("created_at", { ascending: true });

  const parsed = solicitudesSchema.safeParse(data ?? []);
  const solicitudes = parsed.success ? parsed.data : [];

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <ClubBrand tone="default" />
          <span className="text-sm text-muted">Administración</span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-8 lg:py-12">
        <div className="space-y-1">
          <Heading as="h1" size="lg">
            Solicitudes pendientes
          </Heading>
          <Text tone="muted">
            Revisá los datos personales y aprobá o rechazá cada solicitud de alta.
          </Text>
        </div>

        {error || !parsed.success ? (
          <Alert variant="error">
            No pudimos cargar las solicitudes. Intentá nuevamente en unos minutos.
          </Alert>
        ) : solicitudes.length === 0 ? (
          <Alert variant="info" title="Sin solicitudes">
            No hay solicitudes pendientes por revisar.
          </Alert>
        ) : (
          <ul className="space-y-4">
            {solicitudes.map((solicitud) => (
              <li key={solicitud.id}>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-xl">
                      {solicitud.nombre} {solicitud.apellido}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="font-medium text-muted">DNI</dt>
                        <dd className="text-ink">{solicitud.dni}</dd>
                      </div>
                      <div>
                        <dt className="font-medium text-muted">Fecha de nacimiento</dt>
                        <dd className="text-ink">{formatFecha(solicitud.fecha_nacimiento)}</dd>
                      </div>
                      <div className="break-words">
                        <dt className="font-medium text-muted">Correo electrónico</dt>
                        <dd className="text-ink">{solicitud.email}</dd>
                      </div>
                      <div>
                        <dt className="font-medium text-muted">Teléfono</dt>
                        <dd className="text-ink">{solicitud.telefono}</dd>
                      </div>
                    </dl>
                    <AdminSolicitudActions socioId={solicitud.id} />
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
