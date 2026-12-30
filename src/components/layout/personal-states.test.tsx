import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import InicioError from "@/app/inicio/error";
import InicioLoading from "@/app/inicio/loading";
import PortalError from "@/app/portal/error";
import PortalLoading from "@/app/portal/loading";
import PerfilError from "@/app/portal/perfil/error";
import PerfilLoading from "@/app/portal/perfil/loading";
import SolicitudError from "@/app/solicitud/error";
import SolicitudLoading from "@/app/solicitud/loading";

const NAV_ESCRITORIO = "Navegación de la cuenta personal";
const REGION_USUARIO = "Opciones de la cuenta";

function abrirMenuUsuario() {
  fireEvent.click(screen.getByRole("button", { name: "Mi cuenta" }));
  return screen.getByRole("region", { name: REGION_USUARIO });
}

function abrirMenuMovil() {
  fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
  return screen.getByRole("dialog", { name: "Menú" });
}

describe("estados de carga personales", () => {
  it("muestra la carga pública del inicio sin navegación privada", () => {
    render(<InicioLoading />);

    const estado = screen.getByRole("status");
    expect(estado).toHaveAttribute("aria-busy", "true");
    expect(within(estado).getByText("Cargando el inicio del club")).toHaveClass("sr-only");

    const nav = screen.getByRole("navigation", { name: "Navegación institucional" });
    expect(within(nav).getByRole("link", { name: "Inicio" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).queryByRole("link", { name: /solicitud/i })).not.toBeInTheDocument();

    const header = screen.getByRole("banner");
    expect(within(header).getByRole("link", { name: "Ingresar" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(within(header).getByRole("link", { name: "Crear cuenta" })).toHaveAttribute(
      "href",
      "/crear-cuenta",
    );
    expect(screen.queryByRole("button", { name: "Mi cuenta" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cerrar sesión" })).not.toBeInTheDocument();
  });

  it("muestra la carga accesible de solicitud con la navegación correspondiente", () => {
    render(<SolicitudLoading />);

    const estado = screen.getByRole("status");
    expect(estado).toHaveAttribute("aria-busy", "true");
    expect(within(estado).getByText("Cargando solicitud de membresía")).toHaveClass("sr-only");

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    expect(within(nav).getByRole("link", { name: "Solicitud de membresía" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("link", { name: "Solicitud de membresía" })).toHaveAttribute(
      "href",
      "/solicitud",
    );
    expect(within(nav).queryByRole("link", { name: /espacio personal/i })).not.toBeInTheDocument();

    const region = abrirMenuUsuario();
    expect(
      within(region).queryByRole("link", { name: "Espacio personal" }),
    ).not.toBeInTheDocument();
    expect(within(region).queryByRole("link", { name: "Mi perfil" })).not.toBeInTheDocument();
  });

  it("muestra la carga accesible de portal con Espacio personal activo dentro de Mi cuenta", () => {
    render(<PortalLoading />);

    const estado = screen.getByRole("status");
    expect(estado).toHaveAttribute("aria-busy", "true");
    expect(within(estado).getByText("Cargando portal de socios")).toHaveClass("sr-only");

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    expect(within(nav).getByRole("link", { name: "Inicio" })).not.toHaveAttribute("aria-current");
    expect(within(nav).queryByRole("link", { name: /espacio personal/i })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: /solicitud/i })).not.toBeInTheDocument();

    const region = abrirMenuUsuario();
    const espacioPersonal = within(region).getByRole("link", { name: "Espacio personal" });
    expect(espacioPersonal).toHaveAttribute("href", "/portal");
    expect(espacioPersonal).toHaveAttribute("aria-current", "page");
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

  it("muestra la carga accesible de Mi perfil con la sección activa dentro de Mi cuenta", () => {
    render(<PerfilLoading />);

    const estado = screen.getByRole("status");
    expect(estado).toHaveAttribute("aria-busy", "true");
    expect(within(estado).getByText("Cargando tu perfil")).toHaveClass("sr-only");

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    expect(within(nav).queryByRole("link", { name: /espacio personal/i })).not.toBeInTheDocument();

    const region = abrirMenuUsuario();
    expect(within(region).getByRole("link", { name: "Mi perfil" })).toHaveAttribute(
      "href",
      "/portal/perfil",
    );
    expect(within(region).getByRole("link", { name: "Mi perfil" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(region).getByRole("link", { name: "Espacio personal" })).not.toHaveAttribute(
      "aria-current",
    );

    const dialog = abrirMenuMovil();
    expect(within(dialog).getByRole("button", { name: "Mi cuenta" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    const enlacePerfil = within(dialog).getByRole("link", { name: "Mi perfil" });
    expect(enlacePerfil).toHaveAttribute("href", "/portal/perfil");
    expect(enlacePerfil).toHaveAttribute("aria-current", "page");
    expect(within(dialog).getByRole("link", { name: "Espacio personal" })).not.toHaveAttribute(
      "aria-current",
    );
  });
});

describe("estados de error personales", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("muestra un error seguro en la portada pública sin menciones a la sesión", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const reset = vi.fn();

    render(<InicioError error={new Error("detalle interno sensible")} reset={reset} />);

    expect(
      screen.getByRole("heading", { level: 2, name: "No pudimos mostrar esta página" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/no pudimos cargar el contenido del inicio/i)).toBeInTheDocument();
    expect(screen.queryByText(/tu sesión sigue activa/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/detalle interno sensible/i)).not.toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Navegación institucional" });
    expect(within(nav).getByRole("link", { name: "Inicio" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const header = screen.getByRole("banner");
    expect(within(header).queryByRole("button", { name: "Mi cuenta" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Volver al inicio" })).toHaveAttribute(
      "href",
      "/inicio",
    );

    expect(consoleError).toHaveBeenCalledWith("Error en el sitio institucional.", {
      digest: null,
    });
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain("detalle interno sensible");
  });

  it("muestra un error seguro en solicitud con su navegación activa", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const reset = vi.fn();

    render(<SolicitudError error={new Error("detalle interno sensible")} reset={reset} />);

    expect(
      screen.getByRole("heading", { level: 2, name: "No pudimos mostrar esta página" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/tu sesión sigue activa/i)).toBeInTheDocument();
    expect(screen.queryByText(/detalle interno sensible/i)).not.toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    expect(within(nav).getByRole("link", { name: "Solicitud de membresía" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Volver al inicio" })).toHaveAttribute(
      "href",
      "/inicio",
    );

    expect(consoleError).toHaveBeenCalledWith("Error en el espacio personal.", {
      digest: null,
    });
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain("detalle interno sensible");
  });

  it("muestra un error seguro en portal con Espacio personal activo dentro de Mi cuenta", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const reset = vi.fn();

    render(<PortalError error={new Error("detalle interno sensible")} reset={reset} />);

    expect(
      screen.getByRole("heading", { level: 2, name: "No pudimos mostrar esta página" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/detalle interno sensible/i)).not.toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    expect(within(nav).getByRole("link", { name: "Inicio" })).not.toHaveAttribute("aria-current");
    expect(within(nav).queryByRole("link", { name: /espacio personal/i })).not.toBeInTheDocument();

    const region = abrirMenuUsuario();
    const espacioPersonal = within(region).getByRole("link", { name: "Espacio personal" });
    expect(espacioPersonal).toHaveAttribute("href", "/portal");
    expect(espacioPersonal).toHaveAttribute("aria-current", "page");

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Volver al inicio" })).toHaveAttribute(
      "href",
      "/inicio",
    );
    expect(consoleError).toHaveBeenCalledWith("Error en el espacio personal.", {
      digest: null,
    });
  });

  it("muestra el error seguro de Mi perfil con la sección activa dentro de Mi cuenta", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const reset = vi.fn();

    render(<PerfilError error={new Error("detalle interno sensible")} reset={reset} />);

    expect(
      screen.getByRole("heading", { level: 2, name: "No pudimos mostrar esta página" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/detalle interno sensible/i)).not.toBeInTheDocument();

    const region = abrirMenuUsuario();
    expect(within(region).getByRole("link", { name: "Mi perfil" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(region).getByRole("link", { name: "Espacio personal" })).not.toHaveAttribute(
      "aria-current",
    );

    const dialog = abrirMenuMovil();
    expect(within(dialog).getByRole("button", { name: "Mi cuenta" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(dialog).getByRole("link", { name: "Mi perfil" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(dialog).getByRole("link", { name: "Espacio personal" })).not.toHaveAttribute(
      "aria-current",
    );

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith("Error en el espacio personal.", {
      digest: null,
    });
  });

  it("registra solo el digest del error fuera de desarrollo", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = Object.assign(new Error("detalle interno sensible"), {
      digest: "digest-123",
    });

    render(<PortalError error={error} reset={vi.fn()} />);

    expect(consoleError).toHaveBeenCalledWith("Error en el espacio personal.", {
      digest: "digest-123",
    });
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain("detalle interno sensible");
  });
});
