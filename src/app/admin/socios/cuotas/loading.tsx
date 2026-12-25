export default function CuotasLoading() {
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <span className="text-base font-semibold text-ink">Club Deportivo Alsina</span>
          <span className="text-sm text-muted">Administración</span>
        </div>
      </header>

      <main
        aria-busy="true"
        aria-label="Cargando cuotas"
        className="mx-auto max-w-5xl space-y-6 px-5 py-8 sm:px-8 lg:py-12"
      >
        <div className="space-y-2">
          <div className="h-8 w-48 animate-pulse rounded-lg bg-line" />
          <div className="h-5 w-80 max-w-full animate-pulse rounded-lg bg-line" />
        </div>
        <div className="h-28 animate-pulse rounded-2xl border border-line bg-surface" />
        <div className="space-y-3 rounded-2xl border border-line bg-surface p-5">
          <div className="h-12 animate-pulse rounded-lg bg-line" />
          <div className="h-12 animate-pulse rounded-lg bg-line" />
          <div className="h-12 animate-pulse rounded-lg bg-line" />
        </div>
      </main>
    </div>
  );
}
