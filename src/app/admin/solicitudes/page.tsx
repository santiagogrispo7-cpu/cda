import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ClubBrand } from "@/components/layout/club-brand";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Heading, Text } from "@/components/ui/typography";
import { LogoutForm } from "@/features/auth/logout-form";
import { AdminReabrirSolicitud } from "@/features/usuarios/admin-reabrir-solicitud";
import { AdminSolicitudActions } from "@/features/usuarios/admin-solicitud-actions";
import { obtenerAccesoAdministrativo } from "@/lib/auth/admin-access";
import { puedeGestionarSocios } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Solicitudes de socios",
};

const solicitudSchema = z.object({
  id: z.string(),
  nombre: z.string(),
  apellido: z.string(),
  dni: z.string(),
  email: z.string(),
  telefono: z.string(),
  fecha_nacimiento: z.string(),
  estado: z.enum(["pendiente", "rechazada", "expirada"]),
  motivo_rechazo: z.string().nullable(),
});

const solicitudesSchema = z.array(solicitudSchema);

type SolicitudRevision = z.infer<typeof solicitudSchema>;

function formatFecha(value: string): string {
  const [year, month, day] = value.split("-");
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}

function DatosSolicitud({ solicitud }: { solicitud: SolicitudRevision }) {
  return (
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
  );
}

export default async function AdminSolicitudesPage() {
  const supabase = await createClient();
  const acceso = await obtenerAccesoAdministrativo(
    supabase,
    () => supabase.rpc("acceso_administrativo_bloqueado"),
    { permitirRol: puedeGestionarSocios },
  );

  if (!acceso.permitido) {
    redirect("/admin/login");
  }

  const { error: materializacionError } = await supabase.rpc(
    "materializar_reservas_vencidas",
  );

  let data: unknown = null;
  let queryError: unknown = materializacionError;

  if (!materializacionError) {
    const resultado = await supabase
      .from("socios")
      .select(
        "id, nombre, apellido, dni, email, telefono, fecha_nacimiento, estado, motivo_rechazo",
      )
      .in("estado", ["pendiente", "rechazada", "expirada"])
      .order("created_at", { ascending: true });
    data = resultado.data;
    queryError = resultado.error;
  }

  const parsed = solicitudesSchema.safeParse(data ?? []);
  const solicitudes = parsed.success ? parsed.data : [];
  const hayError = Boolean(queryError) || !parsed.success;
  const pendientes = solicitudes.filter((solicitud) => solicitud.estado === "pendiente");
  const paraReabrir = solicitudes.filter((solicitud) => solicitud.estado !== "pendiente");

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <ClubBrand tone="default" />
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-muted sm:inline">Administración</span>
            <LogoutForm destino="/admin/login" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-8 px-5 py-8 sm:px-8 lg:py-12">
        <div className="space-y-1">
          <Heading as="h1" size="lg">
            Solicitudes de socios
          </Heading>
          <Text tone="muted">
            Revisá las solicitudes pendientes y reabrí las rechazadas o vencidas cuando corresponda.
          </Text>
        </div>

        {hayError ? (
          <Alert variant="error">
            No pudimos cargar las solicitudes. Intentá nuevamente en unos minutos.
          </Alert>
        ) : (
          <>
            <section aria-labelledby="pendientes-title" className="space-y-4">
              <div className="space-y-1">
                <Heading as="h2" size="md" id="pendientes-title">
                  Pendientes
                </Heading>
                <Text size="sm" tone="muted">
                  Aprobá o rechazá las solicitudes que esperan revisión.
                </Text>
              </div>

              {pendientes.length === 0 ? (
                <Alert variant="info" title="Sin solicitudes pendientes">
                  No hay solicitudes pendientes por revisar.
                </Alert>
              ) : (
                <ul className="space-y-4">
                  {pendientes.map((solicitud) => (
                    <li key={solicitud.id}>
                      <Card>
                        <CardHeader>
                          <Heading as="h3" size="md">
                            {solicitud.nombre} {solicitud.apellido}
                          </Heading>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <DatosSolicitud solicitud={solicitud} />
                          <AdminSolicitudActions socioId={solicitud.id} />
                        </CardContent>
                      </Card>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="reabrir-title" className="space-y-4">
              <div className="space-y-1">
                <Heading as="h2" size="md" id="reabrir-title">
                  Rechazadas y vencidas
                </Heading>
                <Text size="sm" tone="muted">
                  Reabrí una solicitud rechazada o vencida indicando el motivo; vuelve a quedar
                  pendiente de revisión.
                </Text>
              </div>

              {paraReabrir.length === 0 ? (
                <Alert variant="info" title="Sin solicitudes para reabrir">
                  No hay solicitudes rechazadas ni vencidas.
                </Alert>
              ) : (
                <ul className="space-y-4">
                  {paraReabrir.map((solicitud) => (
                    <li key={solicitud.id}>
                      <Card>
                        <CardHeader>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Heading as="h3" size="md">
                              {solicitud.nombre} {solicitud.apellido}
                            </Heading>
                            <Badge variant="neutral">
                              {solicitud.estado === "rechazada" ? "Rechazada" : "Expirada"}
                            </Badge>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <DatosSolicitud solicitud={solicitud} />
                          {solicitud.estado === "rechazada" && solicitud.motivo_rechazo ? (
                            <Text size="sm" tone="muted">
                              Motivo de rechazo: {solicitud.motivo_rechazo}
                            </Text>
                          ) : null}
                          {solicitud.estado === "expirada" ? (
                            <Text size="sm" tone="muted">
                              La reserva de DNI venció antes de la revisión.
                            </Text>
                          ) : null}
                          <AdminReabrirSolicitud socioId={solicitud.id} />
                        </CardContent>
                      </Card>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
