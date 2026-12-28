import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminFinanzasShell } from "@/components/layout/admin-finanzas-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterForm } from "@/components/ui/filter-form";
import { Input } from "@/components/ui/input";
import { PaginationNav } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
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
      acciones={
        <ButtonLink href="/admin/socios/pagos/nuevo">Registrar pago</ButtonLink>
      }
    >
      <FilterForm method="get" action="/admin/socios/pagos">
        {filtros.socioId ? <input type="hidden" name="socioId" value={filtros.socioId} /> : null}
        <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] md:items-end">
          <div className="min-w-0 space-y-1.5">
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

          <div className="min-w-0 space-y-1.5">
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
              <ButtonLink href="/admin/socios/pagos" variant="ghost">
                Limpiar
              </ButtonLink>
            ) : null}
          </div>
        </div>
      </FilterForm>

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
        <EmptyState
          title="Sin pagos"
          description={
            hayFiltros
              ? "No hay pagos que coincidan con los filtros seleccionados."
              : "Todavía no se registraron pagos."
          }
        />
      ) : (
        <TableContainer>
          <Table className="min-w-[1020px]">
            <caption className="sr-only">Historial de pagos</caption>
            <TableHeader>
              <tr>
                <TableHeadCell>Fecha de pago</TableHeadCell>
                <TableHeadCell>Socio</TableHeadCell>
                <TableHeadCell>Importe</TableHeadCell>
                <TableHeadCell>Aplicado</TableHeadCell>
                <TableHeadCell>Saldo disponible</TableHeadCell>
                <TableHeadCell>Estado</TableHeadCell>
                <TableHeadCell>Registrado por</TableHeadCell>
                <TableHeadCell>
                  <span className="sr-only">Acciones</span>
                </TableHeadCell>
              </tr>
            </TableHeader>
            <TableBody>
              {pagos.map((pago) => (
                <TableRow key={pago.id} align="top">
                  <TableCell className="whitespace-nowrap">
                    {formatearFecha(pago.fechaPago)}
                  </TableCell>
                  <TableCell>
                    <TextLink href={`/admin/socios/${pago.socioId}`}>
                      {pago.socio.nombre} {pago.socio.apellido}
                    </TextLink>
                    <span className="mt-0.5 block text-xs text-muted">DNI {pago.socio.dni}</span>
                  </TableCell>
                  <TableCell className="font-medium whitespace-nowrap">
                    {formatearMoneda(pago.importe)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatearMoneda(pago.importeAplicado)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatearMoneda(pago.saldoDisponible)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={pago.estado === "activo" ? "success" : "danger"} dot>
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
                  </TableCell>
                  <TableCell className="break-words">
                    {responsableAdministrativo("admin", pago.registradoPor)}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <TextLink href={`/admin/socios/pagos/${pago.id}`}>Ver detalle</TextLink>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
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
