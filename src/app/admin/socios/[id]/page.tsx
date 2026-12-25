import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ClubBrand } from "@/components/layout/club-brand";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextLink } from "@/components/ui/text-link";
import { Heading, Text } from "@/components/ui/typography";
import { LogoutForm } from "@/features/auth/logout-form";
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
import type { SocioMembresiaEvento } from "@/types/socios";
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

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div>
      <dt className="font-medium text-muted">{etiqueta}</dt>
      <dd className="break-words text-ink">{valor}</dd>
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
      <div className="space-y-1">
        <Heading as="h1" size="lg">
          {socio.nombre} {socio.apellido}
        </Heading>
        <Text tone="muted">Ficha individual del socio</Text>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Datos personales</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 text-sm">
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
              <Badge variant={socio.estado === "aprobada" ? "brand" : "neutral"}>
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
              <Badge variant={socio.membresia_estado === "activa" ? "brand" : "neutral"}>
                {etiquetaEstadoMembresia(socio.membresia_estado)}
              </Badge>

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
            <Text size="sm" tone="muted">
              Todavía no hay cambios de membresía registrados.
            </Text>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <caption className="sr-only">Historial de cambios de membresía</caption>
                <thead className="border-b border-line text-xs tracking-wide text-muted uppercase">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-semibold first:pl-0">
                      Fecha
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Cambio
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Responsable
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Motivo
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {historial.eventos.map((evento) => (
                    <tr key={String(evento.id)} className="align-top">
                      <td className="px-3 py-3 whitespace-nowrap text-ink first:pl-0">
                        {formatearFechaHora(evento.creado_en)}
                      </td>
                      <td className="px-3 py-3 text-ink">
                        {evento.estado_anterior
                          ? etiquetaEstadoMembresia(evento.estado_anterior)
                          : SIN_MEMBRESIA}{" "}
                        → {etiquetaEstadoMembresia(evento.estado_nuevo)}
                      </td>
                      <td className="px-3 py-3 break-all text-ink">
                        {responsableEvento(evento)}
                      </td>
                      <td className="px-3 py-3 break-words text-ink">
                        {evento.motivo ?? "Sin motivo indicado"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cuotas y pagos</CardTitle>
          <CardDescription>
            Consultá el historial de cuotas del socio o registrá un pago a su nombre.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-4">
          <TextLink href={`/admin/socios/cuotas?socioId=${socio.id}`}>
            Ver cuotas y pagos del socio
          </TextLink>
          {socio.estado === "aprobada" ? (
            <TextLink href={`/admin/socios/pagos/nuevo?socioId=${socio.id}`}>
              Registrar pago
            </TextLink>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Registro administrativo</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <Dato etiqueta="Rol en el registro" valor={socio.rol} />
            <Dato etiqueta="Fecha de alta" valor={formatearFechaHora(socio.created_at)} />
            <Dato etiqueta="Última actualización" valor={formatearFechaHora(socio.updated_at)} />
          </dl>
        </CardContent>
      </Card>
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

      <main className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-8 lg:py-12">
        <Link
          href="/admin/socios"
          className="inline-flex text-sm font-medium text-brand-700 underline-offset-4 hover:underline"
        >
          ← Volver al listado de socios
        </Link>

        {socio ? (
          <DetalleSocio socio={socio} historial={historial} />
        ) : (
          <Alert variant="error">
            No pudimos cargar la ficha del socio. Intentá nuevamente en unos minutos.
          </Alert>
        )}
      </main>
    </div>
  );
}
