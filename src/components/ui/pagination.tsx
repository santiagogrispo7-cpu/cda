import Link from "next/link";
import { cn } from "@/lib/cn";

export type PaginationNavProps = {
  pagina: number;
  totalPaginas: number;
  anteriorHref: string | null;
  siguienteHref: string | null;
};

const baseLinkClass =
  "inline-flex min-h-11 items-center justify-center rounded-xl border px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";

export function PaginationNav({
  pagina,
  totalPaginas,
  anteriorHref,
  siguienteHref,
}: PaginationNavProps) {
  if (totalPaginas <= 1) return null;

  return (
    <nav
      aria-label="Paginación"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-sm shadow-card-sm sm:px-5"
    >
      <span className="text-muted">
        Página {pagina} de {totalPaginas}
      </span>
      <div className="flex items-center gap-2">
        {anteriorHref ? (
          <Link
            href={anteriorHref}
            className={cn(
              baseLinkClass,
              "border-line bg-white text-ink hover:border-brand-600 hover:text-brand-700",
            )}
          >
            Anterior
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className={cn(
              baseLinkClass,
              "cursor-not-allowed border-line bg-background text-muted opacity-70",
            )}
          >
            Anterior
          </span>
        )}
        {siguienteHref ? (
          <Link
            href={siguienteHref}
            className={cn(
              baseLinkClass,
              "border-brand-600 bg-brand-600 text-white hover:border-brand-700 hover:bg-brand-700",
            )}
          >
            Siguiente
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className={cn(
              baseLinkClass,
              "cursor-not-allowed border-line bg-background text-muted opacity-70",
            )}
          >
            Siguiente
          </span>
        )}
      </div>
    </nav>
  );
}
