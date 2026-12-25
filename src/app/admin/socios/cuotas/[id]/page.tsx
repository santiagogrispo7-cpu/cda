import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { AdminFinanzasShell } from "@/components/layout/admin-finanzas-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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

export const metadata: Metadata = {
  title: "Detalle de cuota",
};

type CuotaDetallePageProps = {
  params: Promise<{ id: string }>;
};

function Dato({ etiqueta, valor }: { etiqueta: string; valor: ReactNode }) {
  return (
    <div>
      <dt className="font-medium text-muted">{etiqueta}</dt>
      <dd className="break-words text-ink">{valor}</dd>
    </div>
  );
}

function DetalleCuota({ detalle }: { detalle: CuotaAdminDetalle }) {
  const { cuota, socio, aplicaciones, eventos } = detalle;

  return (
    <>
      <TextLink href="/admin/socios/cuotas" className="inline-flex text-sm">
        ← Volver al listado de cuotas
      </TextLink>

      <Card>
        <CardHeader>
          <CardTitle>Resumen de la cuota</CardTitle>
          <CardDescription>
            Importe original, pagos aplicados y saldo pendiente calculados a partir de las
            aplicaciones activas.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={cuota.estado === "pagada" ? "brand" : "neutral"}>
              {etiquetaEstadoCuota(cuota.estado)}
            </Badge>
            <Text size="sm" tone="muted">
              Estado según la fecha de referencia del club ({formatearFecha(fechaActualClubISO())})
            </Text>
          </div>

          <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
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
              valor={
                <span className="font-semibold">{formatearMoneda(cuota.saldo)}</span>
              }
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
            <Text size="sm" tone="muted">
              No hay pagos aplicados a esta cuota.
            </Text>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                <caption className="sr-only">Aplicaciones de pagos a la cuota</caption>
                <thead className="border-b border-line text-xs tracking-wide text-muted uppercase">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-semibold first:pl-0">
                      Fecha
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Pago
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Importe aplicado
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Estado
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Responsable
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Motivo de reversión
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {aplicaciones.map((aplicacion) => (
                    <tr key={String(aplicacion.id)} className="align-top">
                      <td className="px-3 py-3 whitespace-nowrap text-ink first:pl-0">
                        {formatearFechaHora(aplicacion.creado_en)}
                      </td>
                      <td className="px-3 py-3 text-ink">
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
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-ink">
                        {formatearMoneda(aplicacion.importe)}
                      </td>
                      <td className="px-3 py-3">
                        <Badge variant={aplicacion.estado === "activa" ? "brand" : "neutral"}>
                          {aplicacion.estado === "activa" ? "Activa" : "Revertida"}
                        </Badge>
                        {aplicacion.revertida_en ? (
                          <span className="mt-1 block text-xs text-muted">
                            {formatearFechaHora(aplicacion.revertida_en)}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 break-all text-ink">
                        {responsableAdministrativo("admin", aplicacion.aplicado_por)}
                        {aplicacion.revertida_por ? (
                          <span className="mt-1 block text-xs text-muted">
                            Reversión: {responsableAdministrativo("admin", aplicacion.revertida_por)}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 break-words text-ink">
                        {aplicacion.motivo_reversion ?? "—"}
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
          <CardTitle>Historial de la cuota</CardTitle>
          <CardDescription>
            Eventos de auditoría registrados para esta cuota, del más reciente al más antiguo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {eventos.length === 0 ? (
            <Text size="sm" tone="muted">
              Todavía no hay eventos registrados para esta cuota.
            </Text>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <caption className="sr-only">Historial de auditoría de la cuota</caption>
                <thead className="border-b border-line text-xs tracking-wide text-muted uppercase">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-semibold first:pl-0">
                      Fecha
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      Evento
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
                  {eventos.map((evento) => (
                    <tr key={String(evento.id)} className="align-top">
                      <td className="px-3 py-3 whitespace-nowrap text-ink first:pl-0">
                        {formatearFechaHora(evento.creado_en)}
                      </td>
                      <td className="px-3 py-3 text-ink">
                        {descripcionEventoCuotasPagos(evento)}
                      </td>
                      <td className="px-3 py-3 break-all text-ink">
                        {responsableAdministrativo(evento.actor_tipo, evento.actor_user_id)}
                      </td>
                      <td className="px-3 py-3 break-words text-ink">
                        {evento.motivo ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
      acciones={
        detalle ? (
          <TextLink href={`/admin/socios/pagos/nuevo?socioId=${detalle.socio.id}`}>
            Registrar pago para este socio
          </TextLink>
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
