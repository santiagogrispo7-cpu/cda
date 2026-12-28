import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminFinanzasShell } from "@/components/layout/admin-finanzas-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterForm } from "@/components/ui/filter-form";
import { Input } from "@/components/ui/input";
import { TextLink } from "@/components/ui/text-link";
import { Text } from "@/components/ui/typography";
import {
  ETIQUETAS_ESTADO_SOLICITUD,
  etiquetaEstadoMembresia,
  normalizarBusqueda,
} from "@/features/socios/admin-socios";
import {
  nombreCompletoSocio,
  obtenerSocioResumenAdmin,
} from "@/features/socios/socio-resumen";
import { AdminPagoFormulario } from "@/features/pagos/admin-pago-formulario";
import {
  buscarSociosParaPago,
  consultarSaldosSocioAdmin,
} from "@/features/pagos/admin-pagos";
import { obtenerAccesoAdministrativo } from "@/lib/auth/admin-access";
import { puedeGestionarSocios } from "@/lib/auth/roles";
import { fechaActualClubISO } from "@/lib/formatting/fecha";
import { formatearMoneda } from "@/lib/formatting/moneda";
import { idUuidSchema } from "@/lib/validation/identificadores";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Registrar pago",
};

type PagoNuevoPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

function primerValor(valor: string | string[] | undefined): string | undefined {
  return Array.isArray(valor) ? valor[0] : valor;
}

export default async function PagoNuevoPage({ searchParams }: PagoNuevoPageProps = {}) {
  const supabase = await createClient();
  const acceso = await obtenerAccesoAdministrativo(
    supabase,
    () => supabase.rpc("acceso_administrativo_bloqueado"),
    { permitirRol: puedeGestionarSocios },
  );

  if (!acceso.permitido) {
    redirect("/admin/login");
  }

  const params = searchParams ? await searchParams : {};
  const q = normalizarBusqueda(primerValor(params.q));
  const socioIdParseado = idUuidSchema.safeParse(primerValor(params.socioId));
  const socioId = socioIdParseado.success ? socioIdParseado.data : null;
  const socioIdInvalido = Boolean(primerValor(params.socioId)) && !socioId;

  const busqueda = !socioId && q ? await buscarSociosParaPago(supabase, q) : null;

  const socioSeleccionado = socioId
    ? await obtenerSocioResumenAdmin(supabase, socioId)
    : null;
  const saldosSeleccionados =
    socioSeleccionado?.ok ? await consultarSaldosSocioAdmin(supabase, socioId as string) : null;

  return (
    <AdminFinanzasShell
      seccion="pagos"
      titulo="Registrar pago"
      descripcion="Buscá y seleccioná un socio para registrar el pago recibido y distribuirlo entre sus cuotas."
      acciones={
        <ButtonLink href="/admin/socios/pagos" variant="secondary">
          Ver historial de pagos
        </ButtonLink>
      }
    >
      {socioIdInvalido ? (
        <Alert variant="error">
          El socio seleccionado no es válido. Volvé a buscarlo desde el listado.
        </Alert>
      ) : null}

      {!socioId ? (
        <>
          <FilterForm method="get" action="/admin/socios/pagos/nuevo">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <div className="min-w-0 space-y-1.5">
                <label htmlFor="q" className="block text-sm font-medium text-ink">
                  Buscar socio
                </label>
                <Input
                  id="q"
                  name="q"
                  type="search"
                  defaultValue={q}
                  placeholder="Nombre, apellido o DNI"
                  maxLength={60}
                />
              </div>
              <Button type="submit">Buscar socios</Button>
            </div>
          </FilterForm>

          {!q ? (
            <Alert variant="info">
              Ingresá nombre, apellido o DNI para buscar al socio y registrar un pago.
            </Alert>
          ) : busqueda && !busqueda.ok ? (
            <Alert variant="error">
              No pudimos buscar socios. Intentá nuevamente en unos minutos.
            </Alert>
          ) : busqueda && busqueda.socios.length === 0 ? (
            <EmptyState
              compact
              title="Sin resultados"
              description={
                <>
                  No se encontraron socios que coincidan con “{q}”. Revisá el texto o probá con el
                  DNI.
                </>
              }
            />
          ) : busqueda ? (
            <div className="space-y-3">
              <Text size="sm" tone="muted">
                Resultados para “{q}”. Seleccioná el socio para continuar.
              </Text>
              <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
                {busqueda.socios.map((socio) => (
                  <li
                    key={socio.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="font-medium text-ink">{nombreCompletoSocio(socio)}</p>
                      <p className="text-sm text-muted">DNI {socio.dni}</p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Badge
                          variant={socio.estado === "aprobada" ? "success" : "neutral"}
                          dot
                        >
                          {ETIQUETAS_ESTADO_SOLICITUD[socio.estado]}
                        </Badge>
                        <Badge variant="neutral">
                          Membresía: {etiquetaEstadoMembresia(socio.membresia_estado)}
                        </Badge>
                      </div>
                    </div>
                    {socio.estado === "aprobada" ? (
                      <ButtonLink
                        href={`/admin/socios/pagos/nuevo?socioId=${socio.id}`}
                        size="md"
                        variant="secondary"
                      >
                        Seleccionar socio
                      </ButtonLink>
                    ) : (
                      <Text size="sm" tone="muted">
                        No habilitado para registrar pagos
                      </Text>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : socioSeleccionado && !socioSeleccionado.ok ? (
        <Alert variant="error" title="Socio no disponible">
          {socioSeleccionado.motivo === "no_encontrado"
            ? "No se encontró el socio seleccionado. Volvé a buscarlo."
            : "No pudimos cargar los datos del socio. Intentá nuevamente en unos minutos."}{" "}
          <TextLink href="/admin/socios/pagos/nuevo">Buscar otro socio</TextLink>
        </Alert>
      ) : socioSeleccionado?.ok ? (
        <>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <CardTitle>{nombreCompletoSocio(socioSeleccionado.socio)}</CardTitle>
                  <CardDescription>
                    DNI {socioSeleccionado.socio.dni} ·{" "}
                    {ETIQUETAS_ESTADO_SOLICITUD[socioSeleccionado.socio.estado]}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <TextLink
                    href="/admin/socios/pagos/nuevo"
                    className="inline-flex min-h-11 items-center"
                  >
                    Cambiar socio
                  </TextLink>
                  <TextLink
                    href={`/admin/socios/${socioSeleccionado.socio.id}`}
                    className="inline-flex min-h-11 items-center"
                  >
                    Ver ficha
                  </TextLink>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={
                    socioSeleccionado.socio.estado === "aprobada" ? "success" : "neutral"
                  }
                  dot
                >
                  {ETIQUETAS_ESTADO_SOLICITUD[socioSeleccionado.socio.estado]}
                </Badge>
                <Badge variant="neutral">
                  Membresía: {etiquetaEstadoMembresia(socioSeleccionado.socio.membresia_estado)}
                </Badge>
              </div>

              {saldosSeleccionados?.ok ? (
                <dl className="grid gap-4 rounded-xl border border-line bg-background/60 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <dt className="font-medium text-muted">Total de cuotas</dt>
                    <dd className="mt-0.5 text-ink">
                      {formatearMoneda(saldosSeleccionados.saldos.resumen.total_cuotas)}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-muted">Total pagado</dt>
                    <dd className="mt-0.5 text-ink">
                      {formatearMoneda(saldosSeleccionados.saldos.resumen.total_pagado)}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-muted">Saldo pendiente</dt>
                    <dd className="mt-0.5 font-semibold text-ink">
                      {formatearMoneda(saldosSeleccionados.saldos.resumen.saldo_pendiente)}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-muted">Cuotas impagas</dt>
                    <dd className="mt-0.5 text-ink">
                      {saldosSeleccionados.saldos.resumen.cuotas_impagas}
                    </dd>
                  </div>
                </dl>
              ) : null}
            </CardContent>
          </Card>

          {saldosSeleccionados && !saldosSeleccionados.ok ? (
            <Alert variant="error">
              No pudimos consultar los saldos del socio. Intentá nuevamente en unos minutos.
            </Alert>
          ) : saldosSeleccionados?.ok ? (
            <AdminPagoFormulario
              socio={socioSeleccionado.socio}
              saldos={saldosSeleccionados.saldos}
              fechaHoy={fechaActualClubISO()}
            />
          ) : null}
        </>
      ) : (
        <Alert variant="error">
          No pudimos cargar los datos del socio. Intentá nuevamente en unos minutos.
        </Alert>
      )}
    </AdminFinanzasShell>
  );
}
