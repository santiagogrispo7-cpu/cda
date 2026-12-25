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
import { ESTADOS_CUOTA, actualizacionVencidasSchema } from "@/types/cuotas";

export const metadata: Metadata = {
  title: "Cuotas",
};

type CuotasPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

function tieneFiltrosActivos(filtros: FiltrosCuotas): boolean {
  return Boolean(filtros.busqueda || filtros.periodo || filtros.estado || filtros.socioId);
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
      acciones={<TextLink href="/admin/socios/pagos/nuevo">Registrar pago</TextLink>}
    >
      <form
        method="get"
        action="/admin/socios/cuotas"
        className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5"
      >
        {filtros.socioId ? <input type="hidden" name="socioId" value={filtros.socioId} /> : null}
        <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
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

          <div className="space-y-1.5">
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
              <TextLink href="/admin/socios/cuotas" className="inline-flex h-11 items-center px-2">
                Limpiar
              </TextLink>
            ) : null}
          </div>
        </div>
      </form>

      {filtros.socioId ? (
        <Alert variant="info">
          Mostrando solo las cuotas del socio seleccionado.{" "}
          <TextLink
            href={construirUrlCuotas({ ...filtros, socioId: null, pagina: 1 })}
          >
            Quitar filtro de socio
          </TextLink>
        </Alert>
      ) : null}

      {hayError ? (
        <Alert variant="error">
          No pudimos cargar las cuotas. Intentá nuevamente en unos minutos.
        </Alert>
      ) : cuotas.length === 0 ? (
        <Alert variant="info" title="Sin cuotas">
          {hayFiltros
            ? "No hay cuotas que coincidan con los filtros seleccionados."
            : "Todavía no se generaron cuotas."}
        </Alert>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
          <table className="w-full min-w-[860px] border-collapse text-left text-sm">
            <caption className="sr-only">Listado de cuotas sociales</caption>
            <thead className="border-b border-line bg-background/70 text-xs tracking-wide text-muted uppercase">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold sm:px-6">
                  Socio
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Período
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Importe
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Pagado
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Saldo pendiente
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Vencimiento
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Estado
                </th>
                <th scope="col" className="px-4 py-3 font-semibold sm:px-6">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {cuotas.map((cuota) => (
                <tr key={cuota.id} className="align-middle hover:bg-background/60">
                  <td className="px-4 py-3.5 sm:px-6">
                    <TextLink href={`/admin/socios/${cuota.socioId}`}>
                      {cuota.socio.nombre} {cuota.socio.apellido}
                    </TextLink>
                    <span className="mt-0.5 block text-xs text-muted">DNI {cuota.socio.dni}</span>
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-ink">
                    {formatearPeriodo(cuota.periodo)}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-ink">
                    {formatearMoneda(cuota.importe)}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-ink">
                    {formatearMoneda(cuota.pagado)}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap font-medium text-ink">
                    {formatearMoneda(cuota.saldo)}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-ink">
                    {formatearFecha(cuota.fechaVencimiento)}
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge variant={cuota.estado === "pagada" ? "brand" : "neutral"}>
                      {etiquetaEstadoCuota(cuota.estado)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap sm:px-6">
                    <TextLink href={`/admin/socios/cuotas/${cuota.id}`}>Ver historial</TextLink>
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
