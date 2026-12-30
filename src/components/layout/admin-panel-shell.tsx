import Link from "next/link";
import type { ReactNode } from "react";
import { ClubBrand } from "@/components/layout/club-brand";
import type { EnlaceNav } from "@/components/layout/admin-nav";
import { LogoutForm } from "@/features/auth/logout-form";
import { cn } from "@/lib/cn";

export type AdminPanelVolver = {
  href: string;
  label: string;
};

export type AdminPanelShellProps = {
  /** Destino de la marca institucional (siempre dentro del mismo panel). */
  marcaHref: string;
  navLabel: string;
  enlaces: readonly EnlaceNav[];
  activoId: string | null;
  /** Centra la navegación como un grupo único y la mantiene en una sola línea en móvil. */
  navCentradaCompacta?: boolean;
  /** En escritorio alinea el borde derecho de «Cerrar sesión» con el contenido principal. */
  cerrarSesionEnBordeDerecho?: boolean;
  volver?: AdminPanelVolver;
  titulo: string;
  descripcion?: ReactNode;
  acciones?: ReactNode;
  children: ReactNode;
};

/**
 * Estructura visual compartida por los paneles administrativos:
 * cabecera con identidad del club, navegación de secciones propias del panel,
 * cierre de sesión y cabecera de página con título y acciones.
 */
export function AdminPanelShell({
  marcaHref,
  navLabel,
  enlaces,
  activoId,
  navCentradaCompacta = false,
  cerrarSesionEnBordeDerecho = false,
  volver,
  titulo,
  descripcion,
  acciones,
  children,
}: AdminPanelShellProps) {
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-line bg-surface">
        <div
          aria-hidden="true"
          className="h-1 bg-gradient-to-r from-brand-700 via-brand-600 to-brand-500"
        />
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 py-3.5 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:gap-x-6 lg:py-4">
            <ClubBrand
              tone="default"
              subtitulo="Administración"
              href={marcaHref}
              className="col-start-1 row-start-1"
            />

            <LogoutForm
              destino="/admin/login"
              variant="secondary"
              className={cn(
                "col-start-2 row-start-1 shrink-0 justify-self-end",
                cerrarSesionEnBordeDerecho && "lg:col-start-3",
              )}
            />

            <nav
              aria-label={navLabel}
              className={cn(
                "col-span-2 row-start-2 border-t border-line pt-2.5",
                navCentradaCompacta
                  ? "lg:col-span-3 lg:col-start-1 lg:row-start-1 lg:justify-self-center lg:border-t-0 lg:pt-0"
                  : "lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:border-t-0 lg:pt-0",
              )}
            >
              <ul
                className={cn(
                  "flex items-center",
                  navCentradaCompacta
                    ? "flex-nowrap justify-center gap-1 sm:gap-2"
                    : "flex-wrap gap-1.5 sm:gap-2 lg:justify-center",
                )}
              >
                {enlaces.map((enlace) => {
                  const activo = enlace.id === activoId;

                  if (enlace.pendiente) {
                    return (
                      <li key={enlace.id} className="min-w-0">
                        <span
                          aria-disabled="true"
                          title="Próximamente"
                          className={cn(
                            "inline-flex min-h-11 cursor-default items-center justify-center gap-1.5 rounded-full border border-dashed border-line font-medium whitespace-nowrap text-muted",
                            navCentradaCompacta
                              ? "px-2.5 text-xs sm:px-4 sm:text-sm"
                              : "px-3.5 text-sm sm:px-4",
                          )}
                        >
                          {enlace.label}
                          <span className="rounded-full bg-background px-1.5 py-0.5 text-[10px] leading-none font-semibold tracking-wide uppercase">
                            Próximamente
                          </span>
                        </span>
                      </li>
                    );
                  }

                  return (
                    <li key={enlace.id} className="min-w-0">
                      <Link
                        href={enlace.href}
                        aria-current={activo ? "page" : undefined}
                        className={cn(
                          "inline-flex min-h-11 items-center justify-center rounded-full font-medium whitespace-nowrap transition-colors",
                          navCentradaCompacta
                            ? "px-2.5 text-xs sm:px-4 sm:text-sm"
                            : "px-3.5 text-sm sm:px-4",
                          activo
                            ? "bg-brand-600 text-white shadow-[0_1px_2px_rgb(32_35_42_/_0.18)] hover:bg-brand-700"
                            : "text-ink hover:bg-brand-50 hover:text-brand-700",
                        )}
                      >
                        {enlace.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
        <div className="space-y-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 space-y-1.5">
              {volver ? (
                <Link
                  href={volver.href}
                  className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-brand-700 underline-offset-4 transition-colors hover:text-brand-800 hover:underline"
                >
                  ← {volver.label}
                </Link>
              ) : null}
              <h1 className="font-display text-2xl leading-tight font-semibold tracking-tight text-ink sm:text-3xl">
                {titulo}
              </h1>
              {descripcion ? (
                <p className="max-w-2xl text-sm leading-6 text-muted sm:text-base">{descripcion}</p>
              ) : null}
            </div>

            {acciones ? (
              <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
                {acciones}
              </div>
            ) : null}
          </div>

          <div className="space-y-6">{children}</div>
        </div>
      </main>
    </div>
  );
}
