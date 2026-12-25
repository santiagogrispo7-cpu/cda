import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ClubBrand } from "@/components/layout/club-brand";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TextLink } from "@/components/ui/text-link";
import { Heading, Text } from "@/components/ui/typography";
import { LogoutForm } from "@/features/auth/logout-form";
import {
  ETIQUETAS_ESTADO_MEMBRESIA,
  ETIQUETAS_ESTADO_SOLICITUD,
  ESTADOS_MEMBRESIA,
  etiquetaEstadoMembresia,
  interpretarFiltrosSocios,
  listarSociosAdmin,
  type FiltrosSocios,
} from "@/features/socios/admin-socios";
import { obtenerAccesoAdministrativo } from "@/lib/auth/admin-access";
import { puedeGestionarSocios } from "@/lib/auth/roles";
import { formatearFecha } from "@/lib/formatting/fecha";
import { createClient } from "@/lib/supabase/server";
import { ESTADOS_SOLICITUD } from "@/types/socios";

export const metadata: Metadata = {
  title: "Socios",
};

type SociosPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

function tieneFiltrosActivos(filtros: FiltrosSocios): boolean {
  return Boolean(filtros.busqueda || filtros.solicitud || filtros.membresia);
}

export default async function SociosPage({ searchParams }: SociosPageProps = {}) {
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
  const filtros = interpretarFiltrosSocios({
    q: params.q,
    solicitud: params.solicitud,
    membresia: params.membresia,
  });
  const hayFiltros = tieneFiltrosActivos(filtros);

  const { error: materializacionError } = await supabase.rpc("materializar_reservas_vencidas");
  const resultado = materializacionError ? null : await listarSociosAdmin(supabase, filtros);
  const hayError = Boolean(materializacionError) || !resultado || !resultado.ok;
  const socios = resultado?.ok ? resultado.socios : [];

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <ClubBrand tone="default" />
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-muted sm:inline">Administración</span>
            <LogoutForm destino="/admin/login" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-5 py-8 sm:px-8 lg:py-12">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <Heading as="h1" size="lg">
              Socios
            </Heading>
            <Text tone="muted">
              Consultá el registro de socios y accedé a la ficha individual de cada uno.
            </Text>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <TextLink href="/admin/socios/cuotas">Cuotas y pagos</TextLink>
            <TextLink href="/admin/socios/configuracion">Configuración</TextLink>
            <TextLink href="/admin/solicitudes">Ver solicitudes</TextLink>
          </div>
        </div>

        <form
          method="get"
          action="/admin/socios"
          className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5"
        >
          <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
            <div className="space-y-1.5">
              <label htmlFor="q" className="block text-sm font-medium text-ink">
                Buscar
              </label>
              <Input
                id="q"
                name="q"
                type="search"
                defaultValue={filtros.busqueda}
                placeholder="Nombre, apellido o DNI"
                maxLength={60}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="solicitud" className="block text-sm font-medium text-ink">
                Estado de solicitud
              </label>
              <select
                id="solicitud"
                name="solicitud"
                defaultValue={filtros.solicitud ?? ""}
                className="h-12 w-full rounded-lg border border-line bg-white px-3 text-base text-ink transition-colors hover:border-muted/40 focus:border-brand-600 focus:ring-4 focus:ring-brand-600/15 focus:outline-none"
              >
                <option value="">Todos</option>
                {ESTADOS_SOLICITUD.map((estado) => (
                  <option key={estado} value={estado}>
                    {ETIQUETAS_ESTADO_SOLICITUD[estado]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="membresia" className="block text-sm font-medium text-ink">
                Estado de membresía
              </label>
              <select
                id="membresia"
                name="membresia"
                defaultValue={filtros.membresia ?? ""}
                className="h-12 w-full rounded-lg border border-line bg-white px-3 text-base text-ink transition-colors hover:border-muted/40 focus:border-brand-600 focus:ring-4 focus:ring-brand-600/15 focus:outline-none"
              >
                <option value="">Todos</option>
                {ESTADOS_MEMBRESIA.map((estado) => (
                  <option key={estado} value={estado}>
                    {ETIQUETAS_ESTADO_MEMBRESIA[estado]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 md:justify-end">
              <Button type="submit">Filtrar</Button>
              {hayFiltros ? (
                <TextLink href="/admin/socios" className="inline-flex h-11 items-center px-2">
                  Limpiar
                </TextLink>
              ) : null}
            </div>
          </div>
        </form>

        {hayError ? (
          <Alert variant="error">
            No pudimos cargar los socios. Intentá nuevamente en unos minutos.
          </Alert>
        ) : socios.length === 0 ? (
          <Alert variant="info" title="Sin socios">
            {hayFiltros
              ? "No hay socios que coincidan con los filtros seleccionados."
              : "Todavía no hay socios registrados."}
          </Alert>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <caption className="sr-only">Listado de socios del club</caption>
              <thead className="border-b border-line bg-background/70 text-xs tracking-wide text-muted uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold sm:px-6">
                    Socio
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    DNI
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Fecha de alta
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Estado de solicitud
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Estado de membresía
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold sm:px-6">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {socios.map((socio) => (
                  <tr key={socio.id} className="align-middle hover:bg-background/60">
                    <td className="px-4 py-3.5 sm:px-6">
                      <Link
                        href={`/admin/socios/${socio.id}`}
                        className="font-medium text-brand-700 underline-offset-4 hover:underline"
                      >
                        {socio.nombre} {socio.apellido}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-ink">{socio.dni}</td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-ink">
                      {formatearFecha(socio.created_at)}
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge variant={socio.estado === "aprobada" ? "brand" : "neutral"}>
                        {ETIQUETAS_ESTADO_SOLICITUD[socio.estado]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge variant={socio.membresia_estado === "activa" ? "brand" : "neutral"}>
                        {etiquetaEstadoMembresia(socio.membresia_estado)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap sm:px-6">
                      <TextLink href={`/admin/socios/${socio.id}`}>Ver ficha</TextLink>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
