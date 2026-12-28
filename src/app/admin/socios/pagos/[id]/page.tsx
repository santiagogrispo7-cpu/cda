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
  responsableAdministrativo,
} from "@/features/cuotas/admin-cuotas";
import { AdminPagoAplicar } from "@/features/pagos/admin-pago-aplicar";
import { AdminPagoAnular } from "@/features/pagos/admin-pago-anular";
import {
  consultarSaldosSocioAdmin,
  etiquetaEstadoPago,
  obtenerPagoAdmin,
  type PagoAdminDetalle,
} from "@/features/pagos/admin-pagos";
import { cuotasDisponiblesParaAplicarPago } from "@/features/pagos/formulario-pago";
import { obtenerAccesoAdministrativo } from "@/lib/auth/admin-access";
import { puedeGestionarSocios } from "@/lib/auth/roles";
import { formatearFecha, formatearFechaHora } from "@/lib/formatting/fecha";
import { formatearMoneda } from "@/lib/formatting/moneda";
import { formatearPeriodo } from "@/lib/formatting/periodo";
import { idUuidSchema } from "@/lib/validation/identificadores";
import { parsearImporteACentavos } from "@/lib/validation/montos";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Detalle de pago",
};

type PagoDetallePageProps = {
  params: Promise<{ id: string }>;
};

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

function DetallePago({
  detalle,
  cuotasDisponibles,
  errorSaldos,
}: {
  detalle: PagoAdminDetalle;
  cuotasDisponibles: ReturnType<typeof cuotasDisponiblesParaAplicarPago>;
  errorSaldos: boolean;
}) {
  const { pago, aplicaciones, eventos } = detalle;
  const saldoDisponibleCentavos = parsearImporteACentavos(pago.saldoDisponible) ?? 0;

  return (
    <>
      {pago.estado === "anulado" ? (
        <Alert variant="error" title="Pago anulado">
          <p>
            Anulado el {formatearFechaHora(pago.anuladoEn)} por{" "}
            {responsableAdministrativo("admin", pago.anuladoPor)}.
          </p>
          <p className="mt-1">
            <span className="font-semibold">Motivo: </span>
            {pago.motivoAnulacion ?? "—"}
          </p>
          <p className="mt-1">
            El pago no se eliminó físicamente: sus aplicaciones quedaron revertidas y el historial
            se conserva.
          </p>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Resumen del pago</CardTitle>
          <CardDescription>
            Datos registrados del pago y saldo disponible para aplicar a cuotas.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={pago.estado === "activo" ? "success" : "danger"} dot>
              {etiquetaEstadoPago(pago.estado)}
            </Badge>
            <Text size="sm" tone="muted">
              Registrado el {formatearFechaHora(pago.creadoEn)}
            </Text>
          </div>

          <dl className="grid gap-x-6 gap-y-4 rounded-xl border border-line bg-background/60 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3 sm:p-5">
            <Dato
              etiqueta="Socio"
              valor={
                <TextLink href={`/admin/socios/${pago.socioId}`}>
                  {pago.socio.nombre} {pago.socio.apellido}
                </TextLink>
              }
            />
            <Dato etiqueta="DNI" valor={pago.socio.dni} />
            <Dato etiqueta="Fecha de pago" valor={formatearFecha(pago.fechaPago)} />
            <Dato etiqueta="Importe" valor={formatearMoneda(pago.importe)} />
            <Dato etiqueta="Importe aplicado" valor={formatearMoneda(pago.importeAplicado)} />
            <Dato
              etiqueta="Saldo disponible"
              valor={<span className="font-semibold">{formatearMoneda(pago.saldoDisponible)}</span>}
            />
            <Dato
              etiqueta="Registrado por"
              valor={responsableAdministrativo("admin", pago.registradoPor)}
            />
            {pago.estado === "anulado" ? (
              <>
                <Dato
                  etiqueta="Anulado por"
                  valor={responsableAdministrativo("admin", pago.anuladoPor)}
                />
                <Dato etiqueta="Fecha de anulación" valor={formatearFechaHora(pago.anuladoEn)} />
              </>
            ) : null}
            <Dato etiqueta="Observaciones" valor={pago.observaciones ?? "Sin observaciones"} />
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Aplicaciones del pago</CardTitle>
          <CardDescription>
            Cuotas a las que se aplicó este pago, incluidas las aplicaciones revertidas por
            anulación.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {aplicaciones.length === 0 ? (
            <EmptyState
              compact
              title="Sin aplicaciones registradas"
              description="Este pago no tiene aplicaciones registradas."
            />
          ) : (
            <TableContainer inset>
              <Table className="min-w-[900px]">
                <caption className="sr-only">Aplicaciones del pago a cuotas</caption>
                <TableHeader>
                  <tr>
                    <TableHeadCell className="sm:px-4">Fecha</TableHeadCell>
                    <TableHeadCell className="sm:px-4">Cuota</TableHeadCell>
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
                        <TextLink href={`/admin/socios/cuotas/${aplicacion.cuota_id}`}>
                          {aplicacion.cuota
                            ? `Cuota ${formatearPeriodo(aplicacion.cuota.periodo)}`
                            : "Ver cuota"}
                        </TextLink>
                        {aplicacion.cuota ? (
                          <span className="mt-0.5 block text-xs text-muted">
                            Importe {formatearMoneda(aplicacion.cuota.importe)} ·{" "}
                            {etiquetaEstadoCuota(aplicacion.cuota.estado)}
                          </span>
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
                            Reversión:{" "}
                            {responsableAdministrativo("admin", aplicacion.revertida_por)}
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
          <CardTitle>Historial del pago</CardTitle>
          <CardDescription>
            Eventos de auditoría registrados para este pago, del más reciente al más antiguo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {eventos.length === 0 ? (
            <EmptyState
              compact
              title="Sin eventos registrados"
              description="Todavía no hay eventos registrados para este pago."
            />
          ) : (
            <TableContainer inset>
              <Table className="min-w-[760px]">
                <caption className="sr-only">Historial de auditoría del pago</caption>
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

      {pago.estado === "activo" ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Aplicar saldo disponible</CardTitle>
              <CardDescription>
                Distribuí el saldo disponible de este pago entre una o varias cuotas pendientes
                del socio.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {saldoDisponibleCentavos <= 0 ? (
                <EmptyState
                  compact
                  title="Pago aplicado en su totalidad"
                  description="El pago está aplicado en su totalidad. No queda saldo disponible para aplicar."
                />
              ) : errorSaldos ? (
                <Alert variant="error">
                  No pudimos consultar las cuotas pendientes del socio. Intentá nuevamente en
                  unos minutos.
                </Alert>
              ) : (
                <AdminPagoAplicar
                  pagoId={pago.id}
                  saldoDisponible={pago.saldoDisponible}
                  cuotasDisponibles={cuotasDisponibles}
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Anular pago</CardTitle>
              <CardDescription>
                La anulación es lógica, requiere motivo y confirmación explícita, y revierte las
                aplicaciones activas del pago.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AdminPagoAnular pagoId={pago.id} />
            </CardContent>
          </Card>
        </>
      ) : null}
    </>
  );
}

export default async function PagoDetallePage({ params }: PagoDetallePageProps) {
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

  const resultado = await obtenerPagoAdmin(supabase, id);
  if (!resultado.ok && resultado.motivo === "no_encontrado") {
    notFound();
  }

  const detalle: PagoAdminDetalle | null = resultado.ok ? resultado.detalle : null;
  const pago = detalle?.pago ?? null;

  let cuotasDisponibles: ReturnType<typeof cuotasDisponiblesParaAplicarPago> = [];
  let errorSaldos = false;

  if (
    detalle &&
    pago &&
    pago.estado === "activo" &&
    (parsearImporteACentavos(pago.saldoDisponible) ?? 0) > 0
  ) {
    const saldos = await consultarSaldosSocioAdmin(supabase, pago.socioId);
    if (!saldos.ok) {
      errorSaldos = true;
    } else {
      const cuotasConAplicacionActiva = new Set(
        detalle.aplicaciones
          .filter((aplicacion) => aplicacion.estado === "activa")
          .map((aplicacion) => aplicacion.cuota_id),
      );
      cuotasDisponibles = cuotasDisponiblesParaAplicarPago(
        saldos.saldos.cuotas,
        cuotasConAplicacionActiva,
      );
    }
  }

  return (
    <AdminFinanzasShell
      seccion="pagos"
      titulo={pago ? `Pago del ${formatearFecha(pago.fechaPago)}` : "Detalle de pago"}
      descripcion="Detalle del pago, cuotas aplicadas, anulaciones e historial de auditoría."
      acciones={
        pago ? (
          <>
            <ButtonLink href="/admin/socios/pagos" variant="secondary">
              Ver historial de pagos
            </ButtonLink>
            {pago.estado === "activo" ? (
              <ButtonLink href={`/admin/socios/pagos/nuevo?socioId=${pago.socioId}`}>
                Registrar otro pago
              </ButtonLink>
            ) : null}
          </>
        ) : null
      }
    >
      {detalle ? (
        <DetallePago
          detalle={detalle}
          cuotasDisponibles={cuotasDisponibles}
          errorSaldos={errorSaldos}
        />
      ) : (
        <Alert variant="error">
          No pudimos cargar el detalle del pago. Intentá nuevamente en unos minutos.
        </Alert>
      )}
    </AdminFinanzasShell>
  );
}
