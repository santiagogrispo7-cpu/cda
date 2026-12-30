export type AdminPanelLoadingProps = {
  /** Etiqueta accesible para el estado de carga (por ejemplo, "Cargando socios"). */
  etiqueta: string;
};

/**
 * Esqueleto de carga alineado con la cabecera y el contenido del panel de socios.
 */
export function AdminPanelLoading({ etiqueta }: AdminPanelLoadingProps) {
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-line bg-surface">
        <div
          aria-hidden="true"
          className="h-1 bg-gradient-to-r from-brand-700 via-brand-600 to-brand-500"
        />
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 py-3.5 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:gap-x-6 lg:py-4">
            <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-2.5 sm:gap-3">
              <div className="size-10 shrink-0 animate-pulse rounded-xl bg-line sm:size-11 lg:size-12" />
              <div className="min-w-0 space-y-1.5">
                <div className="h-4 w-36 max-w-full animate-pulse rounded bg-line sm:w-40" />
                <div className="h-2.5 w-24 animate-pulse rounded bg-line" />
              </div>
            </div>
            <div className="col-start-2 row-start-1 h-11 w-28 animate-pulse justify-self-end rounded-xl bg-line" />
            <div className="col-span-2 row-start-2 flex flex-wrap gap-1.5 border-t border-line pt-2.5 sm:gap-2 lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:justify-center lg:border-t-0 lg:pt-0">
              <div className="h-11 w-32 animate-pulse rounded-full bg-line" />
              <div className="h-11 w-28 animate-pulse rounded-full bg-line" />
              <div className="h-11 w-28 animate-pulse rounded-full bg-line" />
            </div>
          </div>
        </div>
      </header>

      <main
        aria-busy="true"
        aria-label={etiqueta}
        className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10"
      >
        <div className="space-y-2">
          <div className="h-8 w-44 animate-pulse rounded-lg bg-line" />
          <div className="h-5 w-80 max-w-full animate-pulse rounded-lg bg-line" />
        </div>
        <div className="h-24 animate-pulse rounded-2xl border border-line bg-surface sm:h-28" />
        <div className="space-y-3 rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <div className="h-12 animate-pulse rounded-lg bg-line" />
          <div className="h-12 animate-pulse rounded-lg bg-line" />
          <div className="h-12 animate-pulse rounded-lg bg-line" />
        </div>
      </main>
    </div>
  );
}
