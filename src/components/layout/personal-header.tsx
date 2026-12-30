"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { LogoutForm } from "@/features/auth/logout-form";
import { cn } from "@/lib/cn";
import { ClubBrand } from "./club-brand";
import type { EnlacePersonal, SeccionPersonal } from "./personal-nav";

export type PersonalHeaderProps = {
  enlaces: readonly EnlacePersonal[];
  enlaceEspacioPersonal: EnlacePersonal | null;
  enlacePerfil: EnlacePersonal | null;
  seccionActiva: SeccionPersonal | null;
  /** Si es `false`, muestra la cabecera pública institucional sin accesos privados. */
  autenticado?: boolean;
};

const ENLACES_INSTITUCIONALES: readonly EnlacePersonal[] = [
  { id: "inicio", href: "/inicio", label: "Inicio" },
];

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

const ID_MENU_MOVIL = "menu-personal-movil";
const ID_TITULO_MENU_MOVIL = "menu-personal-movil-titulo";
const ID_DESCRIPCION_MENU_MOVIL = "menu-personal-movil-descripcion";
const ID_CUENTA_MOVIL = "menu-personal-movil-cuenta";
const ID_MENU_USUARIO = "menu-usuario-escritorio";

function IconoUsuario({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      className={cn("size-5 shrink-0", className)}
    >
      <circle cx="10" cy="6.75" r="3" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M4.25 16.25c.7-2.55 2.85-4 5.75-4s5.05 1.45 5.75 4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconoEspacioPersonal({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      className={cn("size-5 shrink-0", className)}
    >
      <rect
        x="3.25"
        y="3.25"
        width="5.5"
        height="5.5"
        rx="1.4"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="11.25"
        y="3.25"
        width="5.5"
        height="5.5"
        rx="1.4"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="3.25"
        y="11.25"
        width="5.5"
        height="5.5"
        rx="1.4"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="11.25"
        y="11.25"
        width="5.5"
        height="5.5"
        rx="1.4"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function IconoChevron({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      className={cn("size-4 shrink-0", className)}
    >
      <path
        d="m4 6 4 4 4-4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconoFlecha({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      className={cn("size-4 shrink-0", className)}
    >
      <path
        d="m6 4 4 4-4 4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function clasesEnlaceMovil(activo: boolean): string {
  return cn(
    "flex min-h-12 items-center justify-between gap-3 rounded-xl px-3.5 text-[15px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
    activo
      ? "bg-brand-600 text-white shadow-[0_1px_2px_rgb(32_35_42_/_0.18)]"
      : "text-ink hover:bg-brand-50 hover:text-brand-700",
  );
}

/**
 * Cabecera del espacio personal. En móvil muestra la marca y un botón
 * hamburguesa que abre un panel lateral animado con las secciones y el grupo
 * desplegable «Mi cuenta»; en escritorio muestra la navegación principal
 * centrada y un menú de usuario «Mi cuenta» con espacio personal, perfil y
 * cierre de sesión. Solo renderiza enlaces a secciones implementadas.
 */
export function PersonalHeader({
  enlaces,
  enlaceEspacioPersonal,
  enlacePerfil,
  seccionActiva,
  autenticado = true,
}: PersonalHeaderProps) {
  const enlacesVisibles = autenticado ? enlaces : ENLACES_INSTITUCIONALES;
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [menuUsuarioAbierto, setMenuUsuarioAbierto] = useState(false);
  const [cuentaMovilAbierta, setCuentaMovilAbierta] = useState(false);

  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const userTriggerRef = useRef<HTMLButtonElement>(null);

  const cerrarMenuMovil = useCallback((devolverFoco = false) => {
    setMenuAbierto(false);
    if (devolverFoco) {
      toggleRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    if (!menuAbierto) return;

    const overflowPrevio = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus({ preventScroll: true });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        cerrarMenuMovil(true);
        return;
      }

      if (event.key !== "Tab") return;

      const panel = panelRef.current;
      if (!panel) return;

      const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (elemento) =>
          !elemento.hasAttribute("disabled") &&
          elemento.tabIndex !== -1 &&
          !elemento.closest("[hidden]"),
      );

      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }

      const primero = focusables[0];
      const ultimo = focusables[focusables.length - 1];
      const activo = document.activeElement;

      if (activo === panel || !panel.contains(activo)) {
        event.preventDefault();
        (event.shiftKey ? ultimo : primero).focus();
        return;
      }

      if (event.shiftKey && activo === primero) {
        event.preventDefault();
        ultimo.focus();
      } else if (!event.shiftKey && activo === ultimo) {
        event.preventDefault();
        primero.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = overflowPrevio;
    };
  }, [menuAbierto, cerrarMenuMovil]);

  useEffect(() => {
    if (!menuAbierto || typeof window.matchMedia !== "function") return;

    const consulta = window.matchMedia("(min-width: 1024px)");

    function alCambiar(evento: MediaQueryListEvent) {
      if (evento.matches) {
        setMenuAbierto(false);
      }
    }

    consulta.addEventListener?.("change", alCambiar);
    return () => consulta.removeEventListener?.("change", alCambiar);
  }, [menuAbierto]);

  useEffect(() => {
    if (!menuUsuarioAbierto) return;

    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !userMenuRef.current?.contains(event.target)) {
        setMenuUsuarioAbierto(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuUsuarioAbierto(false);
        userTriggerRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuUsuarioAbierto]);

  const portalActivo = autenticado && seccionActiva === "portal";
  const perfilActivo = autenticado && seccionActiva === "perfil";
  const cuentaActiva = portalActivo || perfilActivo;
  const tieneAccesosCuenta = autenticado && Boolean(enlaceEspacioPersonal || enlacePerfil);

  function alternarMenuMovil() {
    setMenuUsuarioAbierto(false);

    if (!menuAbierto) {
      setCuentaMovilAbierta(cuentaActiva);
    }

    setMenuAbierto((abierto) => !abierto);
  }

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-surface">
      <div
        aria-hidden="true"
        className="relative z-50 h-1 bg-gradient-to-r from-brand-700 via-brand-600 to-brand-500"
      />
      <div className="relative z-50 mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:gap-4">
          <ClubBrand
            tone="default"
            href="/inicio"
            subtitulo={autenticado ? "Espacio personal" : "Sitio institucional"}
            onClick={() => setMenuAbierto(false)}
            className="col-start-1 row-start-1 min-w-0 justify-self-start rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          />

          <nav
            aria-label={
              autenticado ? "Navegación de la cuenta personal" : "Navegación institucional"
            }
            className="hidden min-w-0 lg:col-start-2 lg:row-start-1 lg:flex lg:justify-center"
          >
            <ul className="flex items-center gap-1">
              {enlacesVisibles.map((enlace) => {
                const activo = enlace.id === seccionActiva;

                return (
                  <li key={enlace.id} className="min-w-0">
                    <Link
                      href={enlace.href}
                      aria-current={activo ? "page" : undefined}
                      className={cn(
                        "inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
                        activo
                          ? "bg-brand-600 text-white shadow-[0_1px_2px_rgb(32_35_42_/_0.18)] hover:bg-brand-700"
                          : "border border-transparent text-ink hover:bg-brand-50 hover:text-brand-700",
                      )}
                    >
                      {enlace.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          {autenticado ? (
            <div
              ref={userMenuRef}
              className="relative hidden lg:col-start-3 lg:row-start-1 lg:block lg:justify-self-end"
            >
              <button
                ref={userTriggerRef}
                type="button"
                aria-expanded={menuUsuarioAbierto}
                aria-controls={ID_MENU_USUARIO}
                onClick={() => {
                  setMenuAbierto(false);
                  setMenuUsuarioAbierto((abierto) => !abierto);
                }}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-ink transition-colors hover:border-brand-600/30 hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
                  (menuUsuarioAbierto || cuentaActiva) &&
                    "border-brand-600/30 bg-brand-50 text-brand-700",
                )}
              >
                <IconoUsuario />
                <span>Mi cuenta</span>
                <IconoChevron
                  className={cn("transition-transform", menuUsuarioAbierto && "rotate-180")}
                />
              </button>

              <div
                id={ID_MENU_USUARIO}
                role="region"
                aria-label="Opciones de la cuenta"
                aria-hidden={!menuUsuarioAbierto}
                inert={!menuUsuarioAbierto}
                className={cn(
                  "absolute top-full right-0 z-50 mt-2 w-60 origin-top-right rounded-2xl border border-line bg-surface p-2 shadow-card transition-all duration-200 motion-reduce:transition-none",
                  menuUsuarioAbierto
                    ? "visible translate-y-0 opacity-100"
                    : "invisible -translate-y-1 opacity-0",
                )}
              >
                <p className="px-3 pt-2 pb-1.5 text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
                  Tu cuenta
                </p>

                {enlaceEspacioPersonal ? (
                  <Link
                    href={enlaceEspacioPersonal.href}
                    aria-current={portalActivo ? "page" : undefined}
                    onClick={() => setMenuUsuarioAbierto(false)}
                    className={cn(
                      "flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
                      portalActivo
                        ? "bg-brand-50 text-brand-700"
                        : "text-ink hover:bg-brand-50 hover:text-brand-700",
                    )}
                  >
                    <IconoEspacioPersonal className="size-4" />
                    <span>{enlaceEspacioPersonal.label}</span>
                  </Link>
                ) : null}

                {enlacePerfil ? (
                  <Link
                    href={enlacePerfil.href}
                    aria-current={perfilActivo ? "page" : undefined}
                    onClick={() => setMenuUsuarioAbierto(false)}
                    className={cn(
                      "flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
                      perfilActivo
                        ? "bg-brand-50 text-brand-700"
                        : "text-ink hover:bg-brand-50 hover:text-brand-700",
                    )}
                  >
                    <IconoUsuario className="size-4" />
                    <span>{enlacePerfil.label}</span>
                  </Link>
                ) : null}

                <div aria-hidden="true" className="my-1.5 h-px bg-line" />

                <LogoutForm destino="/login" variant="ghost" fullWidth />
              </div>
            </div>
          ) : (
            <div className="hidden items-center gap-2 lg:col-start-3 lg:row-start-1 lg:flex lg:justify-self-end">
              <Link
                href="/login"
                className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink transition-colors hover:border-brand-600/30 hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
              >
                Ingresar
              </Link>
              <Link
                href="/crear-cuenta"
                className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand-600 px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgb(32_35_42_/_0.18)] transition-colors hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
              >
                Crear cuenta
              </Link>
            </div>
          )}

          <button
            ref={toggleRef}
            type="button"
            aria-label={menuAbierto ? "Cerrar menú de navegación" : "Abrir menú de navegación"}
            aria-expanded={menuAbierto}
            aria-controls={ID_MENU_MOVIL}
            onClick={alternarMenuMovil}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-ink transition-colors hover:border-brand-600/30 hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 lg:hidden"
          >
            <span aria-hidden="true" className="relative block h-4 w-5">
              <span
                className={cn(
                  "absolute top-[3px] left-0 h-0.5 w-5 rounded-full bg-current transition-transform duration-200 ease-out motion-reduce:transition-none",
                  menuAbierto && "translate-y-[4px] rotate-45",
                )}
              />
              <span
                className={cn(
                  "absolute top-1/2 left-0 h-0.5 w-5 -translate-y-1/2 rounded-full bg-current transition-opacity duration-150 motion-reduce:transition-none",
                  menuAbierto && "opacity-0",
                )}
              />
              <span
                className={cn(
                  "absolute bottom-[3px] left-0 h-0.5 w-5 rounded-full bg-current transition-transform duration-200 ease-out motion-reduce:transition-none",
                  menuAbierto && "-translate-y-[4px] -rotate-45",
                )}
              />
            </span>
          </button>
        </div>
      </div>

      <div
        aria-hidden="true"
        data-testid="menu-movil-fondo"
        onClick={() => cerrarMenuMovil(true)}
        className={cn(
          "fixed inset-0 z-40 bg-ink/50 backdrop-blur-[2px] transition-opacity duration-300 motion-reduce:transition-none lg:hidden",
          menuAbierto ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />

      <div
        ref={panelRef}
        id={ID_MENU_MOVIL}
        role="dialog"
        aria-modal="true"
        aria-labelledby={ID_TITULO_MENU_MOVIL}
        aria-describedby={ID_DESCRIPCION_MENU_MOVIL}
        aria-keyshortcuts="Escape"
        aria-hidden={!menuAbierto}
        inert={!menuAbierto}
        tabIndex={-1}
        className={cn(
          "fixed inset-y-0 right-0 z-40 flex w-[min(20rem,85vw)] max-w-full flex-col overflow-hidden border-l border-line bg-surface pt-[4.3125rem] shadow-2xl outline-none transition-transform duration-300 ease-out motion-reduce:transition-none lg:hidden",
          menuAbierto ? "translate-x-0" : "pointer-events-none translate-x-full",
        )}
      >
        <p id={ID_DESCRIPCION_MENU_MOVIL} className="sr-only">
          Presioná Escape, volvé a pulsar el botón de menú o tocá fuera para cerrar.
        </p>
        <div className="flex items-center border-b border-line px-5 py-4">
          <p
            id={ID_TITULO_MENU_MOVIL}
            className="font-display text-base font-semibold tracking-tight text-ink"
          >
            Menú
          </p>
        </div>

        <nav
          aria-label={autenticado ? "Menú de la cuenta personal" : "Menú de navegación"}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4"
        >
          <p className="px-3 pb-2 text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">
            Secciones
          </p>
          <ul className="space-y-1">
            {enlacesVisibles.map((enlace) => {
              const activo = enlace.id === seccionActiva;

              return (
                <li key={enlace.id} className="min-w-0">
                  <Link
                    href={enlace.href}
                    aria-current={activo ? "page" : undefined}
                    onClick={() => setMenuAbierto(false)}
                    className={clasesEnlaceMovil(activo)}
                  >
                    <span className="min-w-0 break-words">{enlace.label}</span>
                    <IconoFlecha className={activo ? "text-white/80" : "text-muted"} />
                  </Link>
                </li>
              );
            })}
          </ul>

          {autenticado ? (
            <div className="mt-5 border-t border-line pt-4">
              <button
                type="button"
                aria-expanded={cuentaMovilAbierta}
                aria-controls={ID_CUENTA_MOVIL}
                onClick={() => setCuentaMovilAbierta((abierta) => !abierta)}
                className={cn(
                  "flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-3.5 text-left text-[15px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
                  cuentaMovilAbierta || cuentaActiva
                    ? "bg-brand-50 text-brand-700"
                    : "text-ink hover:bg-brand-50 hover:text-brand-700",
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <IconoUsuario className="size-4" />
                  <span>Mi cuenta</span>
                </span>
                <IconoChevron
                  className={cn(
                    "transition-transform motion-reduce:transition-none",
                    cuentaMovilAbierta && "rotate-180",
                  )}
                />
              </button>

              <div
                id={ID_CUENTA_MOVIL}
                hidden={!cuentaMovilAbierta}
                className="mt-1 ml-3 space-y-1 border-l border-line pl-2"
              >
                {tieneAccesosCuenta ? (
                  <>
                    {enlaceEspacioPersonal ? (
                      <Link
                        href={enlaceEspacioPersonal.href}
                        aria-current={portalActivo ? "page" : undefined}
                        onClick={() => setMenuAbierto(false)}
                        className={clasesEnlaceMovil(portalActivo)}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <IconoEspacioPersonal className="size-4" />
                          <span className="break-words">{enlaceEspacioPersonal.label}</span>
                        </span>
                        <IconoFlecha className={portalActivo ? "text-white/80" : "text-muted"} />
                      </Link>
                    ) : null}
                    {enlacePerfil ? (
                      <Link
                        href={enlacePerfil.href}
                        aria-current={perfilActivo ? "page" : undefined}
                        onClick={() => setMenuAbierto(false)}
                        className={clasesEnlaceMovil(perfilActivo)}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <IconoUsuario className="size-4" />
                          <span className="break-words">{enlacePerfil.label}</span>
                        </span>
                        <IconoFlecha className={perfilActivo ? "text-white/80" : "text-muted"} />
                      </Link>
                    ) : null}
                  </>
                ) : (
                  <p className="px-3.5 py-2 text-sm leading-6 text-muted">
                    No hay accesos disponibles para tu cuenta por ahora.
                  </p>
                )}
              </div>
            </div>
          ) : null}
        </nav>

        <div className="border-t border-line bg-background/70 p-4">
          {autenticado ? (
            <LogoutForm destino="/login" variant="danger" fullWidth />
          ) : (
            <div className="flex flex-col gap-2">
              <Link
                href="/login"
                onClick={() => setMenuAbierto(false)}
                className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-line bg-white px-4 text-sm font-medium text-ink shadow-[0_1px_2px_rgb(32_35_42_/_0.06)] transition-colors hover:border-brand-600/40 hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
              >
                Ingresar
              </Link>
              <Link
                href="/crear-cuenta"
                onClick={() => setMenuAbierto(false)}
                className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white shadow-[0_1px_2px_rgb(32_35_42_/_0.12)] transition-colors hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
              >
                Crear cuenta
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
