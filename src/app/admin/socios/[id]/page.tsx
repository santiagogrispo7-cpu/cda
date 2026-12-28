import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AdminFinanzasShell } from "@/components/layout/admin-finanzas-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHeadCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { AdminMembresiaAcciones } from "@/features/socios/admin-membresia-acciones";
import {
  ETIQUETAS_ESTADO_SOLICITUD,
  SIN_MEMBRESIA,
  etiquetaEstadoMembresia,
  idSocioSchema,
  obtenerHistorialMembresia,
  obtenerSocioAdmin,
  type ResultadoHistorialMembresia,
  type SocioDetalle,
} from "@/features/socios/admin-socios";
import type { EstadoMembresia, SocioMembresiaEvento } from "@/types/socios";
import { obtenerAccesoAdministrativo } from "@/lib/auth/admin-access";
import { puedeGestionarSocios } from "@/lib/auth/roles";
import { formatearFecha, formatearFechaHora } from "@/lib/formatting/fecha";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Ficha de socio",
};

type SocioDetallePageProps = {
  params: Promise<{ id: string }>;
};

function responsableEvento(evento: SocioMembresiaEvento): string {
  if (evento.actor_tipo === "sistema") return "Sistema";
  return evento.actor_user_id
    ? `Administrador (${evento.actor_user_id})`
    : "Administrador";
}

function varianteEstadoMembresia(estado: EstadoMembresia): "success" | "warning" | "neutral" {
  if (estado === "activa") return "success";
  if (estado === "inactiva") return "warning";
  return "neutral";
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium tracking-wide text-muted uppercase sm:text-sm sm:tracking-normal sm:normal-case">
        {etiqueta}
      </dt>
      <dd className="mt-0.5 break-words text-ink">{valor}</dd>
    </div>
  );
}

function DetalleSocio({
  socio,
  historial,
}: {
  socio: SocioDetalle;
  historial: ResultadoHistorialMembresia;
}) {
  return (
    <>
      <div className="grid gap-6 md:grid-cols-2">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Datos personales</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
              <Dato etiqueta="DNI" valor={socio.dni} />
              <Dato etiqueta="Fecha de nacimiento" valor={formatearFecha(socio.fecha_nacimiento)} />
              <Dato etiqueta="Teléfono" valor={socio.telefono} />
              <Dato etiqueta="Correo electrónico" valor={socio.email} />
            </dl>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Estado de solicitud</CardTitle>
              <CardDescription>
                Estado del trámite de alta en el club. No representa la membresía.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <Badge variant={socio.estado === "aprobada" ? "success" : "neutral"} dot>
                {ETIQUETAS_ESTADO_SOLICITUD[socio.estado]}
              </Badge>

              {socio.estado === "rechazada" && socio.motivo_rechazo ? (
                <p className="text-ink">
                  <span className="font-medium text-muted">Motivo de rechazo: </span>
                  {socio.motivo_rechazo}
                </p>
              ) : null}

              {socio.confirmado_en ? (
                <p className="text-ink">
                  <span className="font-medium text-muted">Correo confirmado: </span>
                  {formatearFechaHora(socio.confirmado_en)}
                </p>
              ) : null}

              {socio.revisado_en ? (
                <p className="text-ink">
                  <span className="font-medium text-muted">Última revisión: </span>
                  {formatearFechaHora(socio.revisado_en)}
                </p>
              ) : null}

              {socio.estado === "pendiente" && socio.expira_en ? (
                <p className="text-ink">
                  <span className="font-medium text-muted">Vence: </span>
                  {formatearFechaHora(socio.expira_en)}
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Estado de membresía</CardTitle>
              <CardDescription>
                Condición actual del socio en el club (activa, inactiva o baja).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {socio.membresia_estado ? (
                <Badge variant={varianteEstadoMembresia(socio.membresia_estado)} dot>
                  {etiquetaEstadoMembresia(socio.membresia_estado)}
                </Badge>
              ) : (
                <Badge variant="neutral">Sin membresía</Badge>
              )}

              {socio.membresia_estado && socio.membresia_actualizada_en ? (
                <p className="text-sm text-ink">
                  <span className="font-medium text-muted">Última actualización: </span>
                  {formatearFechaHora(socio.membresia_actualizada_en)}
                </p>
              ) : null}

              {socio.membresia_estado ? (
                <>
                  <Text size="sm" tone="muted">
                    Los cambios de membresía quedan registrados en el historial con fecha,
                    responsable y motivo.
                  </Text>
                  <div className="border-t border-line pt-4">
                    <AdminMembresiaAcciones
                      socioId={socio.id}
                      estadoActual={socio.membresia_estado}
                    />
                  </div>
                </>
              ) : (
                <Text size="sm" tone="muted">
                  La membresía se asigna automáticamente cuando la solicitud es aprobada. Las
                  solicitudes pendientes, rechazadas o expiradas no tienen membresía asignada.
                </Text>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Historial de membresía</CardTitle>
          <CardDescription>
            Cambios registrados con fecha, responsable del cambio y motivo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!historial.ok ? (
            <Alert variant="error">
              No pudimos cargar el historial de membresía. Intentá nuevamente en unos minutos.
            </Alert>
          ) : historial.eventos.length === 0 ? (
            <EmptyState
              compact
              title="Sin cambios registrados"
              description="Todavía no hay cambios de membresía registrados."
            />
          ) : (
            <TableContainer inset>
              <Table className="min-w-[640px]">
                <caption className="sr-only">Historial de cambios de membresía</caption>
                <TableHeader>
                  <tr>
                    <TableHeadCell className="sm:px-4">Fecha</TableHeadCell>
                    <TableHeadCell className="sm:px-4">Cambio</TableHeadCell>
                    <TableHeadCell className="sm:px-4">Responsable</TableHeadCell>
                    <TableHeadCell className="sm:px-4">Motivo</TableHeadCell>
                  </tr>
                </TableHeader>
                <TableBody>
                  {historial.eventos.map((evento) => (
                    <TableRow key={String(evento.id)} align="top">
                      <TableCell className="whitespace-nowrap sm:px-4">
                        {formatearFechaHora(evento.creado_en)}
                      </TableCell>
                      <TableCell className="sm:px-4">
                        {evento.estado_anterior
                          ? etiquetaEstadoMembresia(evento.estado_anterior)
                          : SIN_MEMBRESIA}{" "}
                        → {etiquetaEstadoMembresia(evento.estado_nuevo)}
                      </TableCell>
                      <TableCell className="break-words sm:px-4">
                        {responsableEvento(evento)}
                      </TableCell>
                      <TableCell className="break-words sm:px-4">
                        {evento.motivo ?? "Sin motivo indicado"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Cuotas y pagos</CardTitle>
            <CardDescription>
              Consultá el historial de cuotas del socio o registrá un pago a su nombre.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <ButtonLink
              href={`/admin/socios/cuotas?socioId=${socio.id}`}
              variant="secondary"
            >
              Ver cuotas y pagos del socio
            </ButtonLink>
            {socio.estado === "aprobada" ? (
              <ButtonLink href={`/admin/socios/pagos/nuevo?socioId=${socio.id}`}>
                Registrar pago
              </ButtonLink>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Registro administrativo</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              <Dato etiqueta="Rol en el registro" valor={socio.rol} />
              <Dato etiqueta="Fecha de alta" valor={formatearFechaHora(socio.created_at)} />
              <Dato etiqueta="Última actualización" valor={formatearFechaHora(socio.updated_at)} />
            </dl>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

export default async function SocioDetallePage({ params }: SocioDetallePageProps) {
  const supabase = await createClient();
  const acceso = await obtenerAccesoAdministrativo(
    supabase,
    () => supabase.rpc("acceso_administrativo_bloqueado"),
    { permitirRol: puedeGestionarSocios },
  );

  if (!acceso.permitido) {
    redirect("/admin/login");
  }

  const { id } = await params;
  if (!idSocioSchema.safeParse(id).success) {
    notFound();
  }

  const { error: materializacionError } = await supabase.rpc("materializar_reservas_vencidas");
  const resultado = materializacionError ? null : await obtenerSocioAdmin(supabase, id);

  if (resultado && !resultado.ok && resultado.motivo === "no_encontrado") {
    notFound();
  }

  const socio = resultado?.ok ? resultado.socio : null;
  const historial: ResultadoHistorialMembresia =
    socio && !materializacionError
      ? await obtenerHistorialMembresia(supabase, id)
      : { ok: false };

  return (
    <AdminFinanzasShell
      seccion={null}
      titulo={socio ? `${socio.nombre} ${socio.apellido}` : "Ficha de socio"}
      descripcion="Ficha individual del socio"
      volver={{ href: "/admin/socios", label: "Volver al listado de socios" }}
    >
      {socio ? (
        <DetalleSocio socio={socio} historial={historial} />
      ) : (
        <Alert variant="error">
          No pudimos cargar la ficha del socio. Intentá nuevamente en unos minutos.
        </Alert>
      )}
    </AdminFinanzasShell>
  );
}
