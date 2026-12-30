import type { ReactNode } from "react";
import { PersonalHeader } from "./personal-header";
import {
  obtenerEnlaceEspacioPersonal,
  obtenerEnlacePerfil,
  obtenerEnlacesPersonales,
  type EnlacePersonal,
  type SeccionPersonal,
} from "./personal-nav";

export type PersonalShellProps = {
  children: ReactNode;
  /** Sección activa para marcar el enlace con `aria-current="page"`. */
  seccionActiva?: SeccionPersonal | null;
  /** Muestra el acceso a la solicitud de membresía (cuenta personal sin socio). */
  permitirSolicitud?: boolean;
  /** Muestra los accesos a «Espacio personal» y «Mi perfil» dentro de «Mi cuenta» (membresía activa). */
  permitirPortal?: boolean;
  /** Si es `false`, la cabecera y el pie usan la variante pública institucional. */
  autenticado?: boolean;
};

/**
 * Estructura común del espacio personal autenticado y de la portada pública:
 * cabecera responsive con menú lateral en móvil, navegación horizontal y menú
 * de usuario en escritorio (o accesos públicos si no hay sesión), contenido
 * centrado y pie institucional. No importa componentes del panel administrativo.
 */
export function PersonalShell({
  children,
  seccionActiva = "inicio",
  permitirSolicitud = false,
  permitirPortal = false,
  autenticado = true,
}: PersonalShellProps) {
  const enlaces: readonly EnlacePersonal[] = autenticado
    ? obtenerEnlacesPersonales({ permitirSolicitud })
    : [];
  const enlaceEspacioPersonal = autenticado ? obtenerEnlaceEspacioPersonal(permitirPortal) : null;
  const enlacePerfil = autenticado ? obtenerEnlacePerfil(permitirPortal) : null;

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <a
        href="#contenido-personal"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-xl focus:bg-surface focus:px-4 focus:text-sm focus:font-medium focus:text-brand-700 focus:shadow-card focus:ring-2 focus:ring-brand-600"
      >
        Saltar al contenido
      </a>

      <PersonalHeader
        enlaces={enlaces}
        enlaceEspacioPersonal={enlaceEspacioPersonal}
        enlacePerfil={enlacePerfil}
        seccionActiva={seccionActiva}
        autenticado={autenticado}
      />

      <main
        id="contenido-personal"
        className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10"
      >
        {children}
      </main>

      <footer className="mt-auto border-t border-line bg-surface">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 py-5 text-xs leading-5 text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p className="font-medium text-ink">Club Deportivo Alsina</p>
          <p>{autenticado ? "Espacio personal · Sitio institucional" : "Sitio institucional"}</p>
        </div>
      </footer>
    </div>
  );
}
