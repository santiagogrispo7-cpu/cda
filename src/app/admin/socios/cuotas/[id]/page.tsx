import type { Metadata } from "next";
import type { ReactNode } from "react";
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
import { TextLink } from "@/components/ui/text-link";
import { Text } from "@/components/ui/typography";
import {
  descripcionEventoCuotasPagos,
  etiquetaEstadoCuota,
  obtenerCuotaAdmin,
  responsableAdministrativo,
  type CuotaAdminDetalle,
} from "@/features/cuotas/admin-cuotas";
import { obtenerAccesoAdministrativo } from "@/lib/auth/admin-access";
import { puedeGestionarSocios } from "@/lib/auth/roles";
import { fechaActualClubISO, formatearFecha, formatearFechaHora } from "@/lib/formatting/fecha";
import { formatearMoneda } from "@/lib/formatting/moneda";
import { formatearPeriodo } from "@/lib/formatting/periodo";
import { idUuidSchema } from "@/lib/validation/identificadores";
import { createClient } from "@/lib/supabase/server";
import type { EstadoCuota } from "@/types/cuotas";

export const metadata: Metadata = {
  title: "Detalle de cuota",
};

type CuotaDetallePageProps = {
  params: Promise<{ id: string }>;
};

function varianteEstadoCuota(estado: EstadoCuota): "success" | "danger" | "neutral" {
  if (estado === "pagada") return "success";
  if (estado === "vencida") return "danger";
  return "neutral";
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium tracking-wide text-muted uppercase sm:text-sm sm:tracking-normal sm:normal-case">
        {etiqueta}
      </dt>
      <dd className="mt-0.5 break-words text-ink">{valor}</dd>
    </div>
  );
}

function DetalleCuota({ detalle }: { detalle: CuotaAdminDetalle }) {
  const { cuota, socio, aplicaciones, eventos } = detalle;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Resumen de la cuota</CardTitle>
          <CardDescription>
            Importe original, pagos aplicados y saldo pendiente calculados a partir de las
            aplicaciones activas.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={varianteEstadoCuota(cuota.estado)} dot>
              {etiquetaEstadoCuota(cuota.estado)}
            </Badge>
            <Text size="sm" tone="muted">
              Estado según la fecha de referencia del club ({formatearFecha(fechaActualClubISO())})
            </Text>
          </div>

          <dl className="grid gap-x-6 gap-y-4 rounded-xl border border-line bg-background/60 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3 sm:p-5">
            <Dato
              etiqueta="Socio"
              valor={
                <TextLink href={`/admin/socios/${socio.id}`}>
                  {socio.nombre} {socio.apellido}
                </TextLink>
              }
            />
            <Dato etiqueta="DNI" valor={socio.dni} />
            <Dato etiqueta="Período" valor={formatearPeriodo(cuota.periodo)} />
            <Dato etiqueta="Importe original" valor={formatearMoneda(cuota.importe)} />
            <Dato etiqueta="Total pagado" valor={formatearMoneda(cuota.pagado)} />
            <Dato
              etiqueta="Saldo pendiente"
              valor={<span className="font-semibold">{formatearMoneda(cuota.saldo)}</span>}
            />
            <Dato etiqueta="Vencimiento" valor={formatearFecha(cuota.fechaVencimiento)} />
            <Dato
              etiqueta="Plazo de gracia hasta"
              valor={formatearFecha(cuota.fechaGraciaHasta)}
            />
            <Dato etiqueta="Última actualización" valor={formatearFechaHora(cuota.actualizadaEn)} />
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Aplicaciones y pagos</CardTitle>
          <CardDescription>
            Pagos aplicados a esta cuota, incluidas las aplicaciones revertidas por anulaciones.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {aplicaciones.length === 0 ? (
            <EmptyState
              compact
              title="Sin pagos aplicados"
              description="No hay pagos aplicados a esta cuota."
            />
          ) : (
            <TableContainer inset>
              <Table className="min-w-[820px]">
                <caption className="sr-only">Aplicaciones de pagos a la cuota</caption>
                <TableHeader>
                  <tr>
                    <TableHeadCell className="sm:px-4">Fecha</TableHeadCell>
                    <TableHeadCell className="sm:px-4">Pago</TableHeadCell>
                    <TableHeadCell className="sm:px-4">Importe aplicado</TableHeadCell>
                    <TableHeadCell className="sm:px-4">Estado</TableHeadCell>
                    <TableHeadCell className="sm:px-4">Responsable</TableHeadCell>
                    <TableHeadCell className="sm:px-4">Motivo de reversión</TableHeadCell>
                  </tr>
                </TableHeader>
                <TableBody>
                  {aplicaciones.map((aplicacion) => (
                    <TableRow key={String(aplicacion.id)} align="top">
                      <TableCell className="whitespace-nowrap sm:px-4">
                        {formatearFechaHora(aplicacion.creado_en)}
                      </TableCell>
                      <TableCell className="sm:px-4">
                        {aplicacion.pago ? (
                          <TextLink href={`/admin/socios/pagos/${aplicacion.pago_id}`}>
                            Pago del {formatearFecha(aplicacion.pago.fechaPago)} ·{" "}
                            {formatearMoneda(aplicacion.pago.importe)}
                          </TextLink>
                        ) : (
                          "Pago no disponible"
                        )}
                        {aplicacion.pago?.estado === "anulado" ? (
                          <span className="block text-xs text-muted">Pago anulado</span>
                        ) : null}
                      </TableCell>
                      <TableCell className="whitespace-nowrap sm:px-4">
                        {formatearMoneda(aplicacion.importe)}
                      </TableCell>
                      <TableCell className="sm:px-4">
                        <Badge variant={aplicacion.estado === "activa" ? "success" : "neutral"} dot>
                          {aplicacion.estado === "activa" ? "Activa" : "Revertida"}
                        </Badge>
                        {aplicacion.revertida_en ? (
                          <span className="mt-1 block text-xs text-muted">
                            {formatearFechaHora(aplicacion.revertida_en)}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="break-words sm:px-4">
                        {responsableAdministrativo("admin", aplicacion.aplicado_por)}
                        {aplicacion.revertida_por ? (
                          <span className="mt-1 block text-xs text-muted">
                            Reversión: {responsableAdministrativo("admin", aplicacion.revertida_por)}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="break-words sm:px-4">
                        {aplicacion.motivo_reversion ?? "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Historial de la cuota</CardTitle>
          <CardDescription>
            Eventos de auditoría registrados para esta cuota, del más reciente al más antiguo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {eventos.length === 0 ? (
            <EmptyState
              compact
              title="Sin eventos registrados"
              description="Todavía no hay eventos registrados para esta cuota."
            />
          ) : (
            <TableContainer inset>
              <Table className="min-w-[760px]">
                <caption className="sr-only">Historial de auditoría de la cuota</caption>
                <TableHeader>
                  <tr>
                    <TableHeadCell className="sm:px-4">Fecha</TableHeadCell>
                    <TableHeadCell className="sm:px-4">Evento</TableHeadCell>
                    <TableHeadCell className="sm:px-4">Responsable</TableHeadCell>
                    <TableHeadCell className="sm:px-4">Motivo</TableHeadCell>
                  </tr>
                </TableHeader>
                <TableBody>
                  {eventos.map((evento) => (
                    <TableRow key={String(evento.id)} align="top">
                      <TableCell className="whitespace-nowrap sm:px-4">
                        {formatearFechaHora(evento.creado_en)}
                      </TableCell>
                      <TableCell className="sm:px-4">
                        {descripcionEventoCuotasPagos(evento)}
                      </TableCell>
                      <TableCell className="break-words sm:px-4">
                        {responsableAdministrativo(evento.actor_tipo, evento.actor_user_id)}
                      </TableCell>
                      <TableCell className="break-words sm:px-4">
                        {evento.motivo ?? "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>
    </>
  );
}

export default async function CuotaDetallePage({ params }: CuotaDetallePageProps) {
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
  if (!idUuidSchema.safeParse(id).success) {
    notFound();
  }

  const resultado = await obtenerCuotaAdmin(supabase, id, fechaActualClubISO());
  if (!resultado.ok && resultado.motivo === "no_encontrado") {
    notFound();
  }

  const detalle = resultado.ok ? resultado.detalle : null;

  return (
    <AdminFinanzasShell
      seccion="cuotas"
      titulo={detalle ? `Cuota ${formatearPeriodo(detalle.cuota.periodo)}` : "Detalle de cuota"}
      descripcion="Detalle de la cuota, pagos aplicados e historial de auditoría."
      volver={{ href: "/admin/socios/cuotas", label: "Volver al listado de cuotas" }}
      acciones={
        detalle ? (
          <ButtonLink href={`/admin/socios/pagos/nuevo?socioId=${detalle.socio.id}`}>
            Registrar pago para este socio
          </ButtonLink>
        ) : null
      }
    >
      {detalle ? (
        <DetalleCuota detalle={detalle} />
      ) : (
        <Alert variant="error">
          No pudimos cargar el detalle de la cuota. Intentá nuevamente en unos minutos.
        </Alert>
      )}
    </AdminFinanzasShell>
  );
}
