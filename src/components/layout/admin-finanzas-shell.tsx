import Link from "next/link";
import type { ReactNode } from "react";
import { ClubBrand } from "@/components/layout/club-brand";
import { Heading, Text } from "@/components/ui/typography";
import { LogoutForm } from "@/features/auth/logout-form";
import { cn } from "@/lib/cn";

export type SeccionFinanzas = "cuotas" | "pagos" | "configuracion";

const ENLACES_FINANZAS: ReadonlyArray<{ id: SeccionFinanzas; href: string; label: string }> = Object.freeze([
  { id: "cuotas", href: "/admin/socios/cuotas", label: "Cuotas" },
  { id: "pagos", href: "/admin/socios/pagos", label: "Pagos" },
  { id: "configuracion", href: "/admin/socios/configuracion", label: "Configuración" },
]);

const ENLACES_CONTENIDO: ReadonlyArray<{ id: string; label: string }> = Object.freeze([
  { id: "noticias", label: "Noticias" },
  { id: "eventos", label: "Eventos" },
  { id: "fiestas", label: "Fiestas" },
  { id: "publicidades", label: "Publicidades" },
  { id: "novedades", label: "Novedades" },
]);

export type AdminFinanzasShellProps = {
  seccion: SeccionFinanzas | "contenido";
  titulo: string;
  descripcion?: string;
  acciones?: ReactNode;
  children: ReactNode;
};

export function AdminFinanzasShell({
  seccion,
  titulo,
  descripcion,
  acciones,
  children,
}: AdminFinanzasShellProps) {
  const esSeccionContenido = seccion === "contenido";
  const esSeccionFinanzas = seccion !== "contenido" && seccion !== undefined;

  return (
    <div className="min-h-dvh bg-background">
      {/* HEADER - IGUAL QUE ACTUAL, SIN MODIFICACIONES */}
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <ClubBrand tone="default" />
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-muted sm:inline">Administración</span>
            <LogoutForm destino="/admin/login" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl pt-0 space-y-6 px-5 py-8 sm:px-8 lg:py-12">
        <div className="flex items-start gap-4">
 {/* SIDEBAR LATERAL - SOLO CUANDO ES SECCIÓN DE CONTENIDO */}
          {esSeccionContenido && (
            <aside
              className="w-64 shrink-0 border-r border-line bg-surface/50 sticky top-24 h-fit sm:h-auto max-h-screen overflow-y-auto"
              aria-label="Menú de secciones de contenido"
            >
              <nav className="space-y-1 px-2 pb-4">
                {ENLACES_CONTENIDO.map((enlace) => {
                  return (
                    <Link
                      key={enlace.id}
                      href={`/admin/contenido?section=${enlace.id}`}
                      aria-current="page"
                      className={cn(
                        "inline-flex h-10 items-center rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                        "bg-brand-600 text-white",
                      )}
                    >
                      {enlace.label}
                    </Link>
                  );
                })}
              </nav>
              <div className="mt-3 text-center text-xs text-muted-foreground">
                <p>Menú de navegación</p>
              </div>
            </aside>
          )}

          {/* ÁREA PRINCIPAL - flexible, ocupa espacio restante */}
          <div className="flex-1 min-w-0 space-y-6">
            {/* Título y descripción - siempre visible */}
            <div className="space-y-3">
              <Link
                href="/admin/socios"
                className="inline-flex items-center gap-2 text-sm font-medium text-brand-700 underline-offset-4 hover:underline"
              >
                ← Volver a socios
              </Link>
              <h1 className="font-display text-ink text-2xl font-semibold tracking-tight">
                {titulo}
              </h1>
            </div>

 {/* ACCIONES PRINCIPALES - siempre a la derecha en desktop */}
            <div className="order-2 sm:order-1 flex items-center gap-2 sm:gap-3">
              {acciones}
            </div>

 {/* ÁREA DE CONTENIDO - grid responsivo */}
            <section className="pt-1 pb-1">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
 {/* Nav horizontal - SOLO EN MOBILE, y solo para contenido */}
                <nav
                  aria-label="Navegación de secciones"
                  className={cn(
                    "hidden sm:flex items-center gap-2 border-b border-line pb-2 mb-4",
                    esSeccionContenido ? "" : "hidden",
                  )}
                >
                  {esSeccionContenido && (
                    ENLACES_CONTENIDO.map((enlace) => {
                      return (
                        <Link
                          key={enlace.id}
                          href={`/admin/contenido?section=${enlace.id}`}
                          aria-current="page"
                          className={cn(
                            "inline-flex h-9 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                            "bg-brand-600 text-white",
                          )}
                        >
                          {enlace.label}
                        </Link>
                      );
                    })
                  )}
                </nav>

                <div className="pt-4">{children}</div>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}