import type { ReactNode } from "react";
import { ClubBrand } from "@/components/layout/club-brand";

export type AdminSimpleHeaderProps = {
  /** Destino de la marca dentro del panel; si se omite, se muestra sin enlace. */
  marcaHref?: string;
  accion?: ReactNode;
};

/**
 * Cabecera institucional reducida para estados de carga, error y no encontrado.
 * Conserva la identidad visual del panel sin navegación ni cierre de sesión.
 */
export function AdminSimpleHeader({ marcaHref, accion }: AdminSimpleHeaderProps) {
  return (
    <header className="border-b border-line bg-surface">
      <div
        aria-hidden="true"
        className="h-1 bg-gradient-to-r from-brand-700 via-brand-600 to-brand-500"
      />
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8 lg:py-4">
        <ClubBrand tone="default" subtitulo="Administración" href={marcaHref} />
        {accion ? <div className="shrink-0">{accion}</div> : null}
      </div>
    </header>
  );
}
