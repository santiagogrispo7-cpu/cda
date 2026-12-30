import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PersonalShell, type PersonalShellProps } from "./personal-shell";

const NAV_ESCRITORIO = "Navegación de la cuenta personal";
const NAV_MOVIL = "Menú de la cuenta personal";
const REGION_USUARIO = "Opciones de la cuenta";

function renderShell(props: Omit<PersonalShellProps, "children"> = {}) {
  return render(
    <PersonalShell {...props}>
      <p>Contenido personal de prueba</p>
    </PersonalShell>,
  );
}

function abrirMenuMovil() {
  fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
  return screen.getByRole("dialog", { name: "Menú" });
}

function abrirMenuUsuario() {
  fireEvent.click(screen.getByRole("button", { name: "Mi cuenta" }));
  return screen.getByRole("region", { name: REGION_USUARIO });
}

function abrirCuentaMovil(dialog: HTMLElement) {
  fireEvent.click(within(dialog).getByRole("button", { name: "Mi cuenta" }));
}

describe("PersonalShell", () => {
  it("muestra la marca institucional, el contenido principal y el acceso de salto", () => {
    renderShell();

    const marca = screen.getByRole("link", { name: /club deportivo alsina/i });
    expect(marca).toHaveAttribute("href", "/inicio");
    expect(screen.getAllByText("Espacio personal").length).toBeGreaterThan(0);

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "contenido-personal");
    expect(main).toHaveClass("w-full", "min-w-0", "max-w-6xl");
    expect(within(main).getByText("Contenido personal de prueba")).toBeInTheDocument();

    expect(screen.getByRole("link", { name: "Saltar al contenido" })).toHaveAttribute(
      "href",
      "#contenido-personal",
    );

    expect(screen.getByText("Club Deportivo Alsina", { selector: "footer p" })).toBeInTheDocument();
  });

  it("mantiene ocultos el menú móvil y el menú de usuario hasta abrirlos", () => {
    renderShell();

    expect(screen.queryByRole("dialog", { name: "Menú" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: REGION_USUARIO })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cerrar sesión" })).not.toBeInTheDocument();
  });

  it("muestra el cierre de sesión desde los formularios de los menús con destino socio", () => {
    renderShell({ permitirPortal: true });

    const region = abrirMenuUsuario();
    const botonEscritorio = within(region).getByRole("button", { name: "Cerrar sesión" });
    expect(botonEscritorio).toBeInTheDocument();
    expect(within(region).getByDisplayValue("socio")).toHaveAttribute("name", "destino");
    expect(screen.queryByRole("link", { name: "Cerrar sesión" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Mi cuenta" }));
    const dialog = abrirMenuMovil();
    const botonMovil = within(dialog).getByRole("button", { name: "Cerrar sesión" });
    expect(botonMovil).toBeInTheDocument();
    expect(within(dialog).getByDisplayValue("socio")).toHaveAttribute("name", "destino");
  });

  it("marca Inicio como sección activa sin mostrar secciones no habilitadas", () => {
    renderShell();

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    const inicio = within(nav).getByRole("link", { name: "Inicio" });

    expect(inicio).toHaveAttribute("href", "/inicio");
    expect(inicio).toHaveAttribute("aria-current", "page");
    expect(within(nav).queryByRole("link", { name: /solicitud/i })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: /espacio personal/i })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: /mi perfil/i })).not.toBeInTheDocument();

    const dialog = abrirMenuMovil();
    const navMovil = within(dialog).getByRole("navigation", { name: NAV_MOVIL });
    expect(within(navMovil).getByRole("link", { name: "Inicio" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(navMovil).queryByRole("link", { name: /solicitud/i })).not.toBeInTheDocument();
    expect(
      within(navMovil).queryByRole("link", { name: /espacio personal/i }),
    ).not.toBeInTheDocument();
    expect(within(navMovil).queryByRole("link", { name: /mi perfil/i })).not.toBeInTheDocument();

    const cuentaMovil = within(dialog).getByRole("button", { name: "Mi cuenta" });
    expect(cuentaMovil).toHaveAttribute("aria-expanded", "false");
    abrirCuentaMovil(dialog);
    expect(cuentaMovil).toHaveAttribute("aria-expanded", "true");
    expect(
      within(dialog).getByText("No hay accesos disponibles para tu cuenta por ahora."),
    ).toBeInTheDocument();

    for (const href of [
      "/portal",
      "/portal/perfil",
      "/portal/mis-cuotas",
      "/portal/mis-pagos",
      "/portal/beneficios",
      "/solicitud",
    ]) {
      expect(document.querySelector(`a[href="${href}"]`)).toBeNull();
    }
  });

  it("habilita y marca la solicitud de membresía para cuentas personales", () => {
    renderShell({ seccionActiva: "solicitud", permitirSolicitud: true });

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    const inicio = within(nav).getByRole("link", { name: "Inicio" });
    const solicitud = within(nav).getByRole("link", { name: "Solicitud de membresía" });

    expect(inicio).not.toHaveAttribute("aria-current");
    expect(solicitud).toHaveAttribute("href", "/solicitud");
    expect(solicitud).toHaveAttribute("aria-current", "page");
    expect(within(nav).queryByRole("link", { name: /espacio personal/i })).not.toBeInTheDocument();

    const dialog = abrirMenuMovil();
    const navMovil = within(dialog).getByRole("navigation", { name: NAV_MOVIL });
    expect(within(navMovil).getByRole("link", { name: "Solicitud de membresía" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(navMovil).queryByRole("link", { name: /mi perfil/i })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Mi cuenta" })).toBeInTheDocument();

    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"),
    );
    expect(focusables.at(-1)).toHaveTextContent("Cerrar sesión");
  });

  it("muestra Espacio personal y Mi perfil dentro de Mi cuenta para una membresía activa", () => {
    renderShell({ seccionActiva: "inicio", permitirPortal: true });

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    expect(within(nav).getByRole("link", { name: "Inicio" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).queryByRole("link", { name: /espacio personal/i })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: /solicitud/i })).not.toBeInTheDocument();

    const region = abrirMenuUsuario();
    const espacioEscritorio = within(region).getByRole("link", { name: "Espacio personal" });
    const perfilEscritorio = within(region).getByRole("link", { name: "Mi perfil" });
    expect(espacioEscritorio).toHaveAttribute("href", "/portal");
    expect(espacioEscritorio).not.toHaveAttribute("aria-current");
    expect(perfilEscritorio).toHaveAttribute("href", "/portal/perfil");
    expect(perfilEscritorio).not.toHaveAttribute("aria-current");

    const dialog = abrirMenuMovil();
    const navMovil = within(dialog).getByRole("navigation", { name: NAV_MOVIL });
    expect(
      within(navMovil).queryByRole("link", { name: /espacio personal/i }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole("link", { name: "Espacio personal" }),
    ).not.toBeInTheDocument();

    abrirCuentaMovil(dialog);
    const espacioMovil = within(dialog).getByRole("link", { name: "Espacio personal" });
    const perfilMovil = within(dialog).getByRole("link", { name: "Mi perfil" });
    expect(espacioMovil).toHaveAttribute("href", "/portal");
    expect(perfilMovil).toHaveAttribute("href", "/portal/perfil");
    expect(
      within(dialog).queryByRole("link", { name: /portal de socios/i }),
    ).not.toBeInTheDocument();

    for (const href of ["/portal/mis-cuotas", "/portal/mis-pagos", "/portal/beneficios"]) {
      expect(document.querySelector(`a[href="${href}"]`)).toBeNull();
    }

    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"),
    );
    expect(focusables.at(-1)).toHaveTextContent("Cerrar sesión");
  });

  it("marca Espacio personal como página activa en Mi cuenta de escritorio y móvil", () => {
    renderShell({ seccionActiva: "portal", permitirPortal: true });

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    expect(within(nav).getByRole("link", { name: "Inicio" })).not.toHaveAttribute("aria-current");

    const region = abrirMenuUsuario();
    expect(within(region).getByRole("link", { name: "Espacio personal" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(region).getByRole("link", { name: "Mi perfil" })).not.toHaveAttribute(
      "aria-current",
    );

    const dialog = abrirMenuMovil();
    expect(within(dialog).getByRole("button", { name: "Mi cuenta" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(dialog).getByRole("link", { name: "Espacio personal" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(dialog).getByRole("link", { name: "Mi perfil" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("marca Mi perfil como página activa en el menú móvil y en el menú de usuario", () => {
    renderShell({ seccionActiva: "perfil", permitirPortal: true });

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    expect(within(nav).queryByRole("link", { name: /espacio personal/i })).not.toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Inicio" })).not.toHaveAttribute("aria-current");

    const region = abrirMenuUsuario();
    expect(within(region).getByRole("link", { name: "Mi perfil" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(region).getByRole("link", { name: "Espacio personal" })).not.toHaveAttribute(
      "aria-current",
    );

    const dialog = abrirMenuMovil();
    expect(
      within(within(dialog).getByRole("navigation", { name: NAV_MOVIL })).getByRole("link", {
        name: "Mi perfil",
      }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("abre el menú móvil, enfoca el diálogo, bloquea el scroll y cierra al pulsar nuevamente el botón", () => {
    renderShell({ permitirSolicitud: true });

    const toggle = screen.getByRole("button", { name: "Abrir menú de navegación" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAttribute("aria-controls", "menu-personal-movil");
    expect(toggle).toHaveClass("size-11", "lg:hidden");
    expect(toggle).toHaveAccessibleName("Abrir menú de navegación");

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAccessibleName("Cerrar menú de navegación");
    const dialog = screen.getByRole("dialog", { name: "Menú" });
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute("tabindex", "-1");
    expect(dialog).toHaveAttribute("aria-keyshortcuts", "Escape");
    expect(dialog).toHaveAccessibleDescription(
      "Presioná Escape, volvé a pulsar el botón de menú o tocá fuera para cerrar.",
    );
    expect(dialog).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog", { name: "Menú" })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
  });

  it("cierra el menú móvil al tocar fuera del panel y devuelve el foco al botón", () => {
    renderShell();
    const toggle = screen.getByRole("button", { name: "Abrir menú de navegación" });
    abrirMenuMovil();

    fireEvent.click(screen.getByTestId("menu-movil-fondo"));

    expect(screen.queryByRole("dialog", { name: "Menú" })).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
  });

  it("cierra el menú móvil al seleccionar una opción", () => {
    renderShell({ permitirSolicitud: true });
    const dialog = abrirMenuMovil();

    fireEvent.click(
      within(within(dialog).getByRole("navigation", { name: NAV_MOVIL })).getByRole("link", {
        name: "Solicitud de membresía",
      }),
    );

    expect(screen.queryByRole("dialog", { name: "Menú" })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
  });

  it("cierra el menú móvil con Escape y devuelve el foco al botón principal", () => {
    renderShell();
    const toggle = screen.getByRole("button", { name: "Abrir menú de navegación" });

    abrirMenuMovil();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Menú" })).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
  });

  it("mantiene el foco dentro del menú móvil al navegar con Tab, incluso dentro de Mi cuenta", () => {
    renderShell({ seccionActiva: "inicio", permitirPortal: true });
    const dialog = abrirMenuMovil();
    const nav = within(dialog).getByRole("navigation", { name: NAV_MOVIL });
    const primerEnlace = within(nav).getByRole("link", { name: "Inicio" });
    const cerrarSesion = within(dialog).getByRole("button", { name: "Cerrar sesión" });

    expect(dialog).toHaveFocus();

    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(primerEnlace).toHaveFocus();

    fireEvent.keyDown(primerEnlace, { key: "Tab", shiftKey: true });
    expect(cerrarSesion).toHaveFocus();

    fireEvent.keyDown(cerrarSesion, { key: "Tab" });
    expect(primerEnlace).toHaveFocus();

    dialog.focus();
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(cerrarSesion).toHaveFocus();

    abrirCuentaMovil(dialog);
    const espacioPersonal = within(dialog).getByRole("link", { name: "Espacio personal" });
    expect(espacioPersonal).toBeInTheDocument();
    cerrarSesion.focus();
    fireEvent.keyDown(cerrarSesion, { key: "Tab" });
    expect(primerEnlace).toHaveFocus();
  });

  it("abre y cierra el menú de usuario de escritorio con el botón, Escape y clic externo", () => {
    renderShell({ permitirPortal: true });
    const boton = screen.getByRole("button", { name: "Mi cuenta" });
    expect(boton).toHaveAttribute("aria-expanded", "false");
    expect(boton).toHaveAttribute("aria-controls", "menu-usuario-escritorio");

    const region = abrirMenuUsuario();
    expect(boton).toHaveAttribute("aria-expanded", "true");
    expect(within(region).getByRole("link", { name: "Espacio personal" })).toBeInTheDocument();
    expect(within(region).getByRole("link", { name: "Mi perfil" })).toBeInTheDocument();

    fireEvent.click(boton);
    expect(boton).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("region", { name: REGION_USUARIO })).not.toBeInTheDocument();

    abrirMenuUsuario();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("region", { name: REGION_USUARIO })).not.toBeInTheDocument();

    abrirMenuUsuario();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("region", { name: REGION_USUARIO })).not.toBeInTheDocument();
    expect(boton).toHaveFocus();
  });

  it("no muestra Espacio personal ni Mi perfil cuando la cuenta no tiene membresía activa", () => {
    renderShell({ permitirSolicitud: true });
    const region = abrirMenuUsuario();

    expect(
      within(region).queryByRole("link", { name: "Espacio personal" }),
    ).not.toBeInTheDocument();
    expect(within(region).queryByRole("link", { name: "Mi perfil" })).not.toBeInTheDocument();
    expect(within(region).getByRole("button", { name: "Cerrar sesión" })).toBeInTheDocument();

    const dialog = abrirMenuMovil();
    const cuentaMovil = within(dialog).getByRole("button", { name: "Mi cuenta" });
    expect(cuentaMovil).toBeInTheDocument();
    abrirCuentaMovil(dialog);
    expect(
      within(dialog).queryByRole("link", { name: /espacio personal|mi perfil/i }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByText("No hay accesos disponibles para tu cuenta por ahora."),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Cerrar sesión" })).toBeInTheDocument();
  });

  it("mantiene la barra del header por encima del overlay y del menú móvil", () => {
    renderShell();
    const header = document.querySelector("header");
    const barra = header?.querySelector(".mx-auto.max-w-6xl");
    const barraSuperior = header?.querySelector(":scope > div[aria-hidden='true']");

    expect(barra).toHaveClass("relative", "z-50");
    expect(barraSuperior).toHaveClass("relative", "z-50");

    const dialog = abrirMenuMovil();
    expect(dialog).toHaveClass("z-40");
    expect(screen.getByTestId("menu-movil-fondo")).toHaveClass("z-40");

    const toggle = screen.getByRole("button", { name: "Cerrar menú de navegación" });
    fireEvent.click(toggle);
    expect(screen.queryByRole("dialog", { name: "Menú" })).not.toBeInTheDocument();
  });

  it("mantiene una estructura responsive sin desbordamiento horizontal", () => {
    renderShell({ seccionActiva: "perfil", permitirPortal: true });

    const header = document.querySelector("header");
    expect(header).toHaveClass("sticky", "top-0", "z-50");
    expect(header?.querySelector(".mx-auto.max-w-6xl > div")).toHaveClass(
      "lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]",
    );

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    expect(nav).toHaveClass("hidden", "min-w-0", "lg:flex", "lg:justify-center");

    for (const enlace of within(nav).getAllByRole("link")) {
      expect(enlace).toHaveClass("min-h-11", "whitespace-nowrap");
    }

    const dialog = abrirMenuMovil();
    expect(dialog).toHaveClass("w-[min(20rem,85vw)]", "max-w-full", "overflow-hidden");
    expect(within(dialog).getByRole("navigation", { name: NAV_MOVIL })).toHaveClass(
      "overflow-y-auto",
      "overscroll-contain",
    );
    expect(within(dialog).getByRole("button", { name: "Mi cuenta" })).toHaveClass("min-h-12");

    for (const enlace of within(dialog).getAllByRole("link")) {
      expect(enlace).toHaveClass("min-h-12");
    }
  });

  it("muestra la variante pública institucional sin accesos privados ni cierre de sesión", () => {
    renderShell({ autenticado: false, permitirSolicitud: true, permitirPortal: true });

    expect(screen.getAllByText("Sitio institucional").length).toBeGreaterThan(0);
    expect(screen.queryByText("Mi cuenta")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mi cuenta" })).not.toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Navegación institucional" });
    expect(within(nav).getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/inicio");
    expect(within(nav).getByRole("link", { name: "Inicio" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    const header = screen.getByRole("banner");
    expect(within(header).getByRole("link", { name: "Ingresar" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(within(header).getByRole("link", { name: "Crear cuenta" })).toHaveAttribute(
      "href",
      "/crear-cuenta",
    );
    expect(within(header).queryByRole("button", { name: "Cerrar sesión" })).not.toBeInTheDocument();

    for (const href of [
      "/portal",
      "/portal/perfil",
      "/portal/mis-cuotas",
      "/portal/mis-pagos",
      "/portal/beneficios",
      "/solicitud",
    ]) {
      expect(document.querySelector(`a[href="${href}"]`)).toBeNull();
    }

    const dialog = abrirMenuMovil();
    const navMovil = within(dialog).getByRole("navigation", { name: "Menú de navegación" });
    expect(within(navMovil).getByRole("link", { name: "Inicio" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(dialog).getByRole("link", { name: "Ingresar" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(within(dialog).getByRole("link", { name: "Crear cuenta" })).toHaveAttribute(
      "href",
      "/crear-cuenta",
    );
    expect(within(dialog).queryByRole("button", { name: "Mi cuenta" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Cerrar sesión" })).not.toBeInTheDocument();
  });
});
