import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminFinanzasShell } from "@/components/layout/admin-finanzas-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PaginationNav } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { TextLink } from "@/components/ui/text-link";
import { responsableAdministrativo } from "@/features/cuotas/admin-cuotas";
import {
  ETIQUETAS_ESTADO_PAGO,
  construirUrlPagos,
  etiquetaEstadoPago,
  interpretarFiltrosPagos,
  listarPagosAdmin,
  type FiltrosPagos,
} from "@/features/pagos/admin-pagos";
import { obtenerAccesoAdministrativo } from "@/lib/auth/admin-access";
import { puedeGestionarSocios } from "@/lib/auth/roles";
import { formatearFecha, formatearFechaHora } from "@/lib/formatting/fecha";
import { formatearMoneda } from "@/lib/formatting/moneda";
import { createClient } from "@/lib/supabase/server";
import { ESTADOS_PAGO } from "@/types/pagos";

export const metadata: Metadata = {
  title: "Pagos",
};

type PagosPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

function tieneFiltrosActivos(filtros: FiltrosPagos): boolean {
  return Boolean(filtros.busqueda || filtros.estado || filtros.socioId);
}

export default async function PagosPage({ searchParams }: PagosPageProps = {}) {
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
  const filtros = interpretarFiltrosPagos({
    q: params.q,
    estado: params.estado,
    socioId: params.socioId,
    pagina: params.pagina,
  });
  const hayFiltros = tieneFiltrosActivos(filtros);
  const resultado = await listarPagosAdmin(supabase, filtros);
  const hayError = !resultado.ok;
  const pagos = resultado.ok ? resultado.pagos : [];
  const totalPaginas = resultado.ok ? resultado.totalPaginas : 0;

  return (
    <AdminFinanzasShell
      seccion="pagos"
      titulo="Pagos"
      descripcion="Historial de pagos registrados, su aplicación a cuotas, saldo disponible y anulaciones."
      acciones={<TextLink href="/admin/socios/pagos/nuevo">Registrar pago</TextLink>}
    >
      <form
        method="get"
        action="/admin/socios/pagos"
        className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5"
      >
        {filtros.socioId ? <input type="hidden" name="socioId" value={filtros.socioId} /> : null}
        <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] md:items-end">
          <div className="space-y-1.5">
            <label htmlFor="q" className="block text-sm font-medium text-ink">
              Buscar socio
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
            <label htmlFor="estado" className="block text-sm font-medium text-ink">
              Estado
            </label>
            <Select id="estado" name="estado" defaultValue={filtros.estado ?? ""}>
              <option value="">Todos</option>
              {ESTADOS_PAGO.map((estado) => (
                <option key={estado} value={estado}>
                  {ETIQUETAS_ESTADO_PAGO[estado]}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2 md:justify-end">
            <Button type="submit">Filtrar</Button>
            {hayFiltros ? (
              <TextLink href="/admin/socios/pagos" className="inline-flex h-11 items-center px-2">
                Limpiar
              </TextLink>
            ) : null}
          </div>
        </div>
      </form>

      {filtros.socioId ? (
        <Alert variant="info">
          Mostrando solo los pagos del socio seleccionado.{" "}
          <TextLink href={construirUrlPagos({ ...filtros, socioId: null, pagina: 1 })}>
            Quitar filtro de socio
          </TextLink>
        </Alert>
      ) : null}

      {hayError ? (
        <Alert variant="error">
          No pudimos cargar los pagos. Intentá nuevamente en unos minutos.
        </Alert>
      ) : pagos.length === 0 ? (
        <Alert variant="info" title="Sin pagos">
          {hayFiltros
            ? "No hay pagos que coincidan con los filtros seleccionados."
            : "Todavía no se registraron pagos."}
        </Alert>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
          <table className="w-full min-w-[1020px] border-collapse text-left text-sm">
            <caption className="sr-only">Historial de pagos</caption>
            <thead className="border-b border-line bg-background/70 text-xs tracking-wide text-muted uppercase">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold sm:px-6">
                  Fecha de pago
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Socio
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Importe
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Aplicado
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Saldo disponible
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Estado
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Registrado por
                </th>
                <th scope="col" className="px-4 py-3 font-semibold sm:px-6">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {pagos.map((pago) => (
                <tr key={pago.id} className="align-top hover:bg-background/60">
                  <td className="px-4 py-3.5 whitespace-nowrap text-ink sm:px-6">
                    {formatearFecha(pago.fechaPago)}
                  </td>
                  <td className="px-4 py-3.5">
                    <TextLink href={`/admin/socios/${pago.socioId}`}>
                      {pago.socio.nombre} {pago.socio.apellido}
                    </TextLink>
                    <span className="mt-0.5 block text-xs text-muted">DNI {pago.socio.dni}</span>
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap font-medium text-ink">
                    {formatearMoneda(pago.importe)}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-ink">
                    {formatearMoneda(pago.importeAplicado)}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-ink">
                    {formatearMoneda(pago.saldoDisponible)}
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge variant={pago.estado === "activo" ? "brand" : "neutral"}>
                      {etiquetaEstadoPago(pago.estado)}
                    </Badge>
                    {pago.estado === "anulado" ? (
                      <span className="mt-1 block max-w-56 text-xs break-words text-muted">
                        {pago.anuladoEn
                          ? `Anulado el ${formatearFechaHora(pago.anuladoEn)}. `
                          : ""}
                        Motivo: {pago.motivoAnulacion ?? "—"}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3.5 break-all text-ink">
                    {responsableAdministrativo("admin", pago.registradoPor)}
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap sm:px-6">
                    <TextLink href={`/admin/socios/pagos/${pago.id}`}>Ver detalle</TextLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!hayError && totalPaginas > 1 ? (
        <PaginationNav
          pagina={filtros.pagina}
          totalPaginas={totalPaginas}
          anteriorHref={
            filtros.pagina > 1 ? construirUrlPagos(filtros, filtros.pagina - 1) : null
          }
          siguienteHref={
            filtros.pagina < totalPaginas
              ? construirUrlPagos(filtros, filtros.pagina + 1)
              : null
          }
        />
      ) : null}
    </AdminFinanzasShell>
  );
}
