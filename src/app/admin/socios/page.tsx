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
import { ESTADOS_SOLICITUD, type EstadoMembresia } from "@/types/socios";

export const metadata: Metadata = {
  title: "Socios",
};

type SociosPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

function tieneFiltrosActivos(filtros: FiltrosSocios): boolean {
  return Boolean(filtros.busqueda || filtros.solicitud || filtros.membresia);
}

function varianteEstadoMembresia(estado: EstadoMembresia | null): BadgeVariant {
  if (estado === "activa") return "success";
  if (estado === "inactiva") return "warning";
  return "neutral";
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
    <AdminFinanzasShell
      seccion={null}
      titulo="Socios"
      descripcion="Consultá el registro de socios y accedé a la ficha individual de cada uno."
    >
      <FilterForm method="get" action="/admin/socios">
        <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
          <div className="min-w-0 space-y-1.5">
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

          <div className="min-w-0 space-y-1.5">
            <label htmlFor="solicitud" className="block text-sm font-medium text-ink">
              Estado de solicitud
            </label>
            <Select id="solicitud" name="solicitud" defaultValue={filtros.solicitud ?? ""}>
              <option value="">Todos</option>
              {ESTADOS_SOLICITUD.map((estado) => (
                <option key={estado} value={estado}>
                  {ETIQUETAS_ESTADO_SOLICITUD[estado]}
                </option>
              ))}
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <label htmlFor="membresia" className="block text-sm font-medium text-ink">
              Estado de membresía
            </label>
            <Select id="membresia" name="membresia" defaultValue={filtros.membresia ?? ""}>
              <option value="">Todos</option>
              {ESTADOS_MEMBRESIA.map((estado) => (
                <option key={estado} value={estado}>
                  {ETIQUETAS_ESTADO_MEMBRESIA[estado]}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2 md:justify-end">
            <Button type="submit">Filtrar</Button>
            {hayFiltros ? (
              <ButtonLink href="/admin/socios" variant="ghost">
                Limpiar
              </ButtonLink>
            ) : null}
          </div>
        </div>
      </FilterForm>

      {hayError ? (
        <Alert variant="error">
          No pudimos cargar los socios. Intentá nuevamente en unos minutos.
        </Alert>
      ) : socios.length === 0 ? (
        <EmptyState
          title="Sin socios"
          description={
            hayFiltros
              ? "No hay socios que coincidan con los filtros seleccionados."
              : "Todavía no hay socios registrados."
          }
        />
      ) : (
        <TableContainer>
          <Table className="min-w-[680px]">
            <caption className="sr-only">Listado de socios del club</caption>
            <TableHeader>
              <tr>
                <TableHeadCell>Socio</TableHeadCell>
                <TableHeadCell>DNI</TableHeadCell>
                <TableHeadCell>Fecha de alta</TableHeadCell>
                <TableHeadCell>Estado de solicitud</TableHeadCell>
                <TableHeadCell>Estado de membresía</TableHeadCell>
                <TableHeadCell>
                  <span className="sr-only">Acciones</span>
                </TableHeadCell>
              </tr>
            </TableHeader>
            <TableBody>
              {socios.map((socio) => (
                <TableRow key={socio.id}>
                  <TableCell>
                    <TextLink href={`/admin/socios/${socio.id}`}>
                      {socio.nombre} {socio.apellido}
                    </TextLink>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{socio.dni}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatearFecha(socio.created_at)}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={socio.estado === "aprobada" ? "success" : "neutral"}
                      dot
                    >
                      {ETIQUETAS_ESTADO_SOLICITUD[socio.estado]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={varianteEstadoMembresia(socio.membresia_estado)} dot>
                      {etiquetaEstadoMembresia(socio.membresia_estado)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <TextLink href={`/admin/socios/${socio.id}`}>Ver ficha</TextLink>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </AdminFinanzasShell>
  );
}
