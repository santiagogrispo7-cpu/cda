import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AdminFinanzasShell } from "@/components/layout/admin-finanzas-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Heading, Text } from "@/components/ui/typography";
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
    <dl className="grid gap-x-6 gap-y-3 rounded-xl border border-line bg-background/60 p-4 text-sm sm:grid-cols-2">
      <div className="min-w-0">
        <dt className="text-xs font-medium tracking-wide text-muted uppercase">DNI</dt>
        <dd className="mt-0.5 text-ink">{solicitud.dni}</dd>
      </div>
      <div className="min-w-0">
        <dt className="text-xs font-medium tracking-wide text-muted uppercase">
          Fecha de nacimiento
        </dt>
        <dd className="mt-0.5 text-ink">{formatFecha(solicitud.fecha_nacimiento)}</dd>
      </div>
      <div className="min-w-0 break-words">
        <dt className="text-xs font-medium tracking-wide text-muted uppercase">
          Correo electrónico
        </dt>
        <dd className="mt-0.5 text-ink">{solicitud.email}</dd>
      </div>
      <div className="min-w-0">
        <dt className="text-xs font-medium tracking-wide text-muted uppercase">Teléfono</dt>
        <dd className="mt-0.5 text-ink">{solicitud.telefono}</dd>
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
    <AdminFinanzasShell
      seccion="solicitudes"
      titulo="Solicitudes de socios"
      descripcion="Revisá las solicitudes pendientes y reabrí las rechazadas o vencidas cuando corresponda."
    >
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
              <EmptyState
                compact
                title="Sin solicitudes pendientes"
                description="No hay solicitudes pendientes por revisar."
              />
            ) : (
              <ul className="grid gap-4 lg:grid-cols-2">
                {pendientes.map((solicitud) => (
                  <li key={solicitud.id} className="min-w-0">
                    <Card className="h-full">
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
              <EmptyState
                compact
                title="Sin solicitudes para reabrir"
                description="No hay solicitudes rechazadas ni vencidas."
              />
            ) : (
              <ul className="grid gap-4 lg:grid-cols-2">
                {paraReabrir.map((solicitud) => (
                  <li key={solicitud.id} className="min-w-0">
                    <Card className="h-full">
                      <CardHeader>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Heading as="h3" size="md">
                            {solicitud.nombre} {solicitud.apellido}
                          </Heading>
                          <Badge
                            variant={solicitud.estado === "rechazada" ? "danger" : "neutral"}
                            dot
                          >
                            {solicitud.estado === "rechazada" ? "Rechazada" : "Expirada"}
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <DatosSolicitud solicitud={solicitud} />
                        {solicitud.estado === "rechazada" && solicitud.motivo_rechazo ? (
                          <div className="rounded-xl border border-brand-600/20 bg-brand-50/60 px-4 py-3">
                            <Text size="sm" className="text-brand-800">
                              Motivo de rechazo: {solicitud.motivo_rechazo}
                            </Text>
                          </div>
                        ) : null}
                        {solicitud.estado === "expirada" ? (
                          <div className="rounded-xl border border-line bg-background/60 px-4 py-3">
                            <Text size="sm" tone="muted">
                              La reserva de DNI venció antes de la revisión.
                            </Text>
                          </div>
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
    </AdminFinanzasShell>
  );
}
