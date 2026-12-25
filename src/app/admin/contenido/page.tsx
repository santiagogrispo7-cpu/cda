import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cn } from "@/lib/cn";
import { ClubBrand } from "@/components/layout/club-brand";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TextLink } from "@/components/ui/text-link";
import { Heading, Text } from "@/components/ui/typography";
import { LogoutForm } from "@/features/auth/logout-form";

export const metadata: Metadata = {
  title: "Contenido",
};

type ContenidoSection = "noticias" | "eventos" | "fiestas" | "publicidades" | "novedades";

type ContenidoPageProps = {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
};

function etiquetaSeccion(seccion: ContenidoSection): string {
  const etiquetas: Record<ContenidoSection, string> = {
    noticias: "Noticias",
    eventos: "Eventos",
    fiestas: "Fiestas",
    publicidades: "Publicidades",
    novedades: "Novedades",
  };
  return etiquetas[seccion];
}

export default async function ContenidoPage({ searchParams }: ContenidoPageProps = {}) {
  const supabase = await import("@/lib/supabase/server").then((m) => m.createClient());

  const acceso = await import("@/lib/auth/admin-access").then((m) =>
    m.obtenerAccesoAdministrativo(
      supabase,
      () => supabase.rpc("acceso_administrativo_bloqueado"),
      { permitirRol: (rol: string) => ["admin_general", "admin_contenido"].includes(rol) }
    )
  );

  if (!acceso.permitido) {
    redirect("/admin/login");
  }

  const params = searchParams ? await searchParams : {};
  const seccion = (params.section as ContenidoSection) || "noticias";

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
              Panel de Contenido
            </Heading>
            <Text tone="muted">
              Gestioná noticias, eventos, fiestas, publicidades y novedades del club.
            </Text>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/admin/contenido?section=noticias"
              className={cn(
                "text-sm font-medium text-brand-700 underline-offset-4 hover:underline",
                seccion === "noticias" ? "text-white bg-brand-600 rounded-md px-3 py-1.5" : ""
              )}
            >
              Noticias
            </Link>
            <Link
              href="/admin/contenido?section=eventos"
              className={cn(
                "text-sm font-medium text-brand-700 underline-offset-4 hover:underline",
                seccion === "eventos" ? "text-white bg-brand-600 rounded-md px-3 py-1.5" : ""
              )}
            >
              Eventos
            </Link>
            <Link
              href="/admin/contenido?section=fiestas"
              className={cn(
                "text-sm font-medium text-brand-700 underline-offset-4 hover:underline",
                seccion === "fiestas" ? "text-white bg-brand-600 rounded-md px-3 py-1.5" : ""
              )}
            >
              Fiestas
            </Link>
            <Link
              href="/admin/contenido?section=publicidades"
              className={cn(
                "text-sm font-medium text-brand-700 underline-offset-4 hover:underline",
                seccion === "publicidades" ? "text-white bg-brand-600 rounded-md px-3 py-1.5" : ""
              )}
            >
              Publicidades
            </Link>
            <Link
              href="/admin/contenido?section=novedades"
              className={cn(
                "text-sm font-medium text-brand-700 underline-offset-4 hover:underline",
                seccion === "novedades" ? "text-white bg-brand-600 rounded-md px-3 py-1.5" : ""
              )}
            >
              Novedades
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
          <p className="text-muted/70 text-sm">
            Seleccioná una sección arriba para ver el contenido.
          </p>
        </div>

        <div className="overflow-x-auto rounded-2xl border bg-surface shadow-card my-6">
          <div className="px-4 py-4 sm:p-6">
            <p className="text-muted/70 text-sm">
              El panel de contenido está organizado en secciones: Noticias, Eventos, Fiestas, Publicidades y Novedades.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}