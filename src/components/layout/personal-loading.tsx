import { PersonalShell } from "./personal-shell";
import type { SeccionPersonal } from "./personal-nav";

export type PersonalLoadingProps = {
  /** Texto accesible para anunciar la carga a lectores de pantalla. */
  etiqueta: string;
  seccionActiva?: SeccionPersonal | null;
  permitirSolicitud?: boolean;
  permitirPortal?: boolean;
  /** `portada` acompaña la portada institucional; `contenido` las vistas internas. */
  variante?: "portada" | "contenido";
  /** Si es `false`, usa la cabecera y el pie públicos institucionales. */
  autenticado?: boolean;
};

/** Esqueleto de carga alineado con la cabecera y el contenido del espacio personal. */
export function PersonalLoading({
  etiqueta,
  seccionActiva,
  permitirSolicitud = false,
  permitirPortal = false,
  variante = "portada",
  autenticado = true,
}: PersonalLoadingProps) {
  return (
    <PersonalShell
      autenticado={autenticado}
      seccionActiva={seccionActiva}
      permitirSolicitud={permitirSolicitud}
      permitirPortal={permitirPortal}
    >
      <div role="status" aria-live="polite" aria-busy="true">
        <span className="sr-only">{etiqueta}</span>

        {variante === "portada" ? (
          <div aria-hidden="true" className="space-y-10 sm:space-y-12">
            <div className="rounded-3xl border border-line bg-surface p-5 shadow-card-sm sm:p-8 lg:p-12">
              <div className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-center">
                <div className="space-y-4">
                  <div className="h-6 w-36 animate-pulse rounded-full bg-line" />
                  <div className="h-10 w-72 max-w-full animate-pulse rounded-lg bg-line" />
                  <div className="h-5 w-96 max-w-full animate-pulse rounded-lg bg-line" />
                  <div className="h-11 w-44 animate-pulse rounded-full bg-line" />
                </div>
                <div className="flex justify-center lg:justify-end">
                  <div className="size-40 animate-pulse rounded-[2rem] bg-line sm:size-48 lg:size-56" />
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="h-7 w-52 animate-pulse rounded bg-line" />
              <div className="grid gap-5 lg:grid-cols-2">
                <div className="h-44 animate-pulse rounded-2xl border border-line bg-surface" />
                <div className="h-44 animate-pulse rounded-2xl border border-line bg-surface" />
              </div>
            </div>

            <div className="space-y-4">
              <div className="h-7 w-48 animate-pulse rounded bg-line" />
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                <div className="h-72 animate-pulse rounded-2xl border border-line bg-surface" />
                <div className="h-72 animate-pulse rounded-2xl border border-line bg-surface" />
                <div className="hidden h-72 animate-pulse rounded-2xl border border-line bg-surface sm:block" />
              </div>
            </div>
          </div>
        ) : (
          <div aria-hidden="true" className="space-y-8">
            <div className="max-w-2xl space-y-3">
              <div className="h-6 w-32 animate-pulse rounded-full bg-line" />
              <div className="h-9 w-56 max-w-full animate-pulse rounded-lg bg-line" />
              <div className="h-5 w-96 max-w-full animate-pulse rounded-lg bg-line" />
            </div>

            <div className="grid gap-5 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)]">
              <div className="space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card-sm sm:p-6">
                <div className="h-6 w-40 animate-pulse rounded bg-line" />
                <div className="h-4 w-56 max-w-full animate-pulse rounded bg-line" />
                <div className="h-12 w-full animate-pulse rounded-xl bg-background" />
                <div className="h-11 w-28 animate-pulse rounded-xl bg-line" />
              </div>
              <div className="space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-card-sm sm:p-6">
                <div className="h-6 w-36 animate-pulse rounded bg-line" />
                <div className="h-4 w-full max-w-xs animate-pulse rounded bg-line" />
                <div className="h-4 w-48 animate-pulse rounded bg-line" />
                <div className="h-11 w-44 max-w-full animate-pulse rounded-xl bg-line" />
              </div>
            </div>
          </div>
        )}
      </div>
    </PersonalShell>
  );
}
