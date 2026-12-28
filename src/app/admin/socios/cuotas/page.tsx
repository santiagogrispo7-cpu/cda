import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminFinanzasShell } from "@/components/layout/admin-finanzas-shell";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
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
import {
  ETIQUETAS_ESTADO_CUOTA,
  construirUrlCuotas,
  etiquetaEstadoCuota,
  interpretarFiltrosCuotas,
  listarCuotasAdmin,
  type FiltrosCuotas,
} from "@/features/cuotas/admin-cuotas";
import { obtenerAccesoAdministrativo } from "@/lib/auth/admin-access";
import { puedeGestionarSocios } from "@/lib/auth/roles";
import { formatearFecha } from "@/lib/formatting/fecha";
import { formatearMoneda } from "@/lib/formatting/moneda";
import { formatearPeriodo } from "@/lib/formatting/periodo";
import { createClient } from "@/lib/supabase/server";
import { ESTADOS_CUOTA, actualizacionVencidasSchema, type EstadoCuota } from "@/types/cuotas";

export const metadata: Metadata = {
  title: "Cuotas",
};

type CuotasPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

function tieneFiltrosActivos(filtros: FiltrosCuotas): boolean {
  return Boolean(filtros.busqueda || filtros.periodo || filtros.estado || filtros.socioId);
}

function varianteEstadoCuota(estado: EstadoCuota): BadgeVariant {
  if (estado === "pagada") return "success";
  if (estado === "vencida") return "danger";
  return "neutral";
}

export default async function CuotasPage({ searchParams }: CuotasPageProps = {}) {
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
  const filtros = interpretarFiltrosCuotas({
    q: params.q,
    periodo: params.periodo,
    estado: params.estado,
    socioId: params.socioId,
    pagina: params.pagina,
  });
  const hayFiltros = tieneFiltrosActivos(filtros);

  let fechaReferencia: string | null = null;
  try {
    const { data, error } = await supabase.rpc("actualizar_cuotas_vencidas");
    if (error) {
      console.error("No se pudo actualizar el estado de las cuotas vencidas.");
    } else {
      const actualizacion = actualizacionVencidasSchema.safeParse(data);
      if (actualizacion.success) {
        fechaReferencia = actualizacion.data.fecha_referencia;
      } else {
        console.error("La actualización de cuotas vencidas devolvió un formato inesperado.");
      }
    }
  } catch {
    console.error("Error inesperado al actualizar las cuotas vencidas.");
  }

  const resultado = fechaReferencia
    ? await listarCuotasAdmin(supabase, filtros, fechaReferencia)
    : null;
  const hayError = !resultado || !resultado.ok;
  const cuotas = resultado?.ok ? resultado.cuotas : [];
  const totalPaginas = resultado?.ok ? resultado.totalPaginas : 0;

  return (
    <AdminFinanzasShell
      seccion="cuotas"
      titulo="Cuotas"
      descripcion="Consultá las cuotas de los socios por período y estado, y accedé al historial de cada una."
      acciones={
        <ButtonLink href="/admin/socios/pagos/nuevo">Registrar pago</ButtonLink>
      }
    >
      <FilterForm method="get" action="/admin/socios/cuotas">
        {filtros.socioId ? <input type="hidden" name="socioId" value={filtros.socioId} /> : null}
        <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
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
            <label htmlFor="periodo" className="block text-sm font-medium text-ink">
              Período
            </label>
            <Input
              id="periodo"
              name="periodo"
              type="month"
              defaultValue={filtros.periodo ?? ""}
            />
          </div>

          <div className="min-w-0 space-y-1.5">
            <label htmlFor="estado" className="block text-sm font-medium text-ink">
              Estado
            </label>
            <Select id="estado" name="estado" defaultValue={filtros.estado ?? ""}>
              <option value="">Todos</option>
              {ESTADOS_CUOTA.map((estado) => (
                <option key={estado} value={estado}>
                  {ETIQUETAS_ESTADO_CUOTA[estado]}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2 md:justify-end">
            <Button type="submit">Filtrar</Button>
            {hayFiltros ? (
              <ButtonLink href="/admin/socios/cuotas" variant="ghost">
                Limpiar
              </ButtonLink>
            ) : null}
          </div>
        </div>
      </FilterForm>

      {filtros.socioId ? (
        <Alert variant="info">
          Mostrando solo las cuotas del socio seleccionado.{" "}
          <TextLink href={construirUrlCuotas({ ...filtros, socioId: null, pagina: 1 })}>
            Quitar filtro de socio
          </TextLink>
        </Alert>
      ) : null}

      {hayError ? (
        <Alert variant="error">
          No pudimos cargar las cuotas. Intentá nuevamente en unos minutos.
        </Alert>
      ) : cuotas.length === 0 ? (
        <EmptyState
          title="Sin cuotas"
          description={
            hayFiltros
              ? "No hay cuotas que coincidan con los filtros seleccionados."
              : "Todavía no se generaron cuotas."
          }
        />
      ) : (
        <TableContainer>
          <Table className="min-w-[860px]">
            <caption className="sr-only">Listado de cuotas sociales</caption>
            <TableHeader>
              <tr>
                <TableHeadCell>Socio</TableHeadCell>
                <TableHeadCell>Período</TableHeadCell>
                <TableHeadCell>Importe</TableHeadCell>
                <TableHeadCell>Pagado</TableHeadCell>
                <TableHeadCell>Saldo pendiente</TableHeadCell>
                <TableHeadCell>Vencimiento</TableHeadCell>
                <TableHeadCell>Estado</TableHeadCell>
                <TableHeadCell>
                  <span className="sr-only">Acciones</span>
                </TableHeadCell>
              </tr>
            </TableHeader>
            <TableBody>
              {cuotas.map((cuota) => (
                <TableRow key={cuota.id}>
                  <TableCell>
                    <TextLink href={`/admin/socios/${cuota.socioId}`}>
                      {cuota.socio.nombre} {cuota.socio.apellido}
                    </TextLink>
                    <span className="mt-0.5 block text-xs text-muted">DNI {cuota.socio.dni}</span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatearPeriodo(cuota.periodo)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatearMoneda(cuota.importe)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatearMoneda(cuota.pagado)}
                  </TableCell>
                  <TableCell className="font-medium whitespace-nowrap">
                    {formatearMoneda(cuota.saldo)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatearFecha(cuota.fechaVencimiento)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={varianteEstadoCuota(cuota.estado)} dot>
                      {etiquetaEstadoCuota(cuota.estado)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <TextLink href={`/admin/socios/cuotas/${cuota.id}`}>Ver historial</TextLink>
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
            filtros.pagina > 1 ? construirUrlCuotas(filtros, filtros.pagina - 1) : null
          }
          siguienteHref={
            filtros.pagina < totalPaginas
              ? construirUrlCuotas(filtros, filtros.pagina + 1)
              : null
          }
        />
      ) : null}
    </AdminFinanzasShell>
  );
}
