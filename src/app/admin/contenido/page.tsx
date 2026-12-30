import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminContenidoShell } from "@/components/layout/admin-contenido-shell";
import { ETIQUETAS_SECCION_CONTENIDO, SECCIONES_CONTENIDO } from "@/components/layout/admin-nav";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { FilterForm } from "@/components/ui/filter-form";
import { Select } from "@/components/ui/select";
import { AdminContenidoPanel } from "@/features/contenido/admin-contenido-panel";
import {
  construirUrlContenido,
  interpretarFiltrosContenido,
  listarHistorialContenidoAdmin,
  listarPublicacionesAdmin,
  type ParametrosBusquedaContenido,
} from "@/features/contenido/admin-contenido";
import { obtenerAccesoAdministrativo } from "@/lib/auth/admin-access";
import { puedeGestionarContenido } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import type { EventoContenidoAdmin, PublicacionAdmin } from "@/types/contenido";

export const metadata: Metadata = {
  title: "Contenido",
};

type ContenidoPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function ContenidoPage({ searchParams }: ContenidoPageProps = {}) {
  const supabase = await createClient();

  const acceso = await obtenerAccesoAdministrativo(
    supabase,
    () => supabase.rpc("acceso_administrativo_bloqueado"),
    { permitirRol: puedeGestionarContenido },
  );

  if (!acceso.permitido) {
    redirect("/admin/login");
  }

  const params = searchParams ? await searchParams : {};
  const filtros = interpretarFiltrosContenido(params as ParametrosBusquedaContenido);

  const listado = await listarPublicacionesAdmin(supabase, filtros);
  let publicaciones: PublicacionAdmin[] = [];
  let historial: Record<string, EventoContenidoAdmin[]> = {};
  let errorCarga: string | null = null;
  let errorHistorial: string | null = null;

  if (listado.ok) {
    publicaciones = listado.publicaciones;
    const resultadoHistorial = await listarHistorialContenidoAdmin(
      supabase,
      publicaciones.map((publicacion) => publicacion.id),
    );
    if (resultadoHistorial.ok) {
      historial = resultadoHistorial.historial;
    } else {
      errorHistorial = resultadoHistorial.error;
    }
  } else {
    errorCarga = listado.error;
  }

  const hayFiltroEstado = filtros.estado !== null;

  return (
    <AdminContenidoShell
      seccion={filtros.seccion}
      titulo="Panel de Contenido"
      descripcion="Gestioná noticias, eventos, fiestas, publicidades y novedades del club."
    >
      <div className="space-y-6">
        <FilterForm method="get" action="/admin/contenido">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
            <div className="min-w-0 space-y-1.5">
              <label htmlFor="section" className="block text-sm font-medium text-ink">
                Tipo de contenido
              </label>
              <Select id="section" name="section" defaultValue={filtros.seccion}>
                {SECCIONES_CONTENIDO.map((seccion) => (
                  <option key={seccion} value={seccion}>
                    {ETIQUETAS_SECCION_CONTENIDO[seccion]}
                  </option>
                ))}
              </Select>
            </div>

            <div className="min-w-0 space-y-1.5">
              <label htmlFor="estado" className="block text-sm font-medium text-ink">
                Estado
              </label>
              <Select id="estado" name="estado" defaultValue={filtros.estado ?? ""}>
                <option value="">Todos</option>
                <option value="borrador">Borradores</option>
                <option value="publicado">Publicadas</option>
              </Select>
            </div>

            <div className="flex flex-wrap items-center gap-2 md:justify-end">
              <Button type="submit">Filtrar</Button>
              {hayFiltroEstado ? (
                <ButtonLink
                  href={construirUrlContenido({ seccion: filtros.seccion, estado: null })}
                  variant="ghost"
                >
                  Limpiar
                </ButtonLink>
              ) : null}
            </div>
          </div>
        </FilterForm>

        <AdminContenidoPanel
          key={`${filtros.seccion}-${filtros.estado ?? "todos"}`}
          seccion={filtros.seccion}
          estadoFiltro={filtros.estado}
          publicacionesIniciales={publicaciones}
          historialInicial={historial}
          errorCarga={errorCarga}
          errorHistorial={errorHistorial}
        />
      </div>
    </AdminContenidoShell>
  );
}
