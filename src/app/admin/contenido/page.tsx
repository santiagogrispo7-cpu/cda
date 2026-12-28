import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdminContenidoShell } from "@/components/layout/admin-contenido-shell";
import type { SeccionContenido } from "@/components/layout/admin-nav";
import {
  ETIQUETAS_SECCION_CONTENIDO,
  interpretarSeccionContenido,
} from "@/components/layout/admin-nav";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { obtenerAccesoAdministrativo } from "@/lib/auth/admin-access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Contenido",
};

type ContenidoPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

const DESCRIPCION_SECCION: Readonly<Record<SeccionContenido, string>> = Object.freeze({
  noticias: "Publicá y administrá las noticias institucionales del club.",
  eventos: "Organizá los eventos y actividades que se muestran en el sitio.",
  fiestas: "Gestioná las fiestas y celebraciones del club.",
  publicidades: "Administrá las publicidades y auspiciantes visibles.",
  novedades: "Revisá las novedades y avisos para la comunidad.",
});

export default async function ContenidoPage({ searchParams }: ContenidoPageProps = {}) {
  const supabase = await createClient();

  const acceso = await obtenerAccesoAdministrativo(
    supabase,
    () => supabase.rpc("acceso_administrativo_bloqueado"),
    { permitirRol: (rol: string) => ["admin_general", "admin_contenido"].includes(rol) },
  );

  if (!acceso.permitido) {
    redirect("/admin/login");
  }

  const params = searchParams ? await searchParams : {};
  const seccion = interpretarSeccionContenido(params.section);
  const etiqueta = ETIQUETAS_SECCION_CONTENIDO[seccion];

  return (
    <AdminContenidoShell
      seccion={seccion}
      titulo="Panel de Contenido"
      descripcion="Gestioná noticias, eventos, fiestas, publicidades y novedades del club."
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <CardTitle>{etiqueta}</CardTitle>
                <CardDescription>{DESCRIPCION_SECCION[seccion]}</CardDescription>
              </div>
              <Badge variant="brand" dot>
                Sección activa
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <EmptyState
              title={`Sin contenido en ${etiqueta}`}
              description="Seleccioná una sección en la navegación para ver el contenido."
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Secciones del panel</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm leading-6 text-muted">
              El panel de contenido está organizado en secciones: Noticias, Eventos, Fiestas,
              Publicidades y Novedades.
            </p>
            <p className="text-sm leading-6 text-muted">
              Usá la navegación superior para cambiar de sección sin salir del panel de contenido.
            </p>
          </CardContent>
        </Card>
      </div>
    </AdminContenidoShell>
  );
}
