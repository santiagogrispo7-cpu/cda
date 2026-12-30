import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONTENIDO_PUBLICO_VACIO,
  obtenerContenidoPublico,
  type ContenidoPublico,
} from "@/features/inicio/contenido-publico";
import { getCuentaActual, type CuentaActual, type SocioActual } from "@/lib/auth/socio-actual";
import InicioPage from "./page";

vi.mock("@/lib/auth/socio-actual", () => ({
  getCuentaActual: vi.fn(),
}));

vi.mock("@/features/inicio/contenido-publico", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/inicio/contenido-publico")>();
  return {
    ...actual,
    obtenerContenidoPublico: vi.fn(),
  };
});

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

const getCuentaActualMock = vi.mocked(getCuentaActual);
const obtenerContenidoPublicoMock = vi.mocked(obtenerContenidoPublico);
const NAV_ESCRITORIO = "Navegación de la cuenta personal";
const NAV_INSTITUCIONAL = "Navegación institucional";
const REGION_USUARIO = "Opciones de la cuenta";

const socioBase: SocioActual = {
  id: "socio-1",
  user_id: "user-1",
  nombre: "Ana",
  apellido: "Pérez",
  email: "ana@club.org",
  rol: "socio",
  estado: "pendiente",
  motivo_rechazo: null,
  confirmado_en: "2026-12-01T10:00:00.000Z",
  expira_en: "2026-12-15T10:00:00.000Z",
  membresia_estado: null,
};

function cuentaConSocio(overrides: Partial<SocioActual> = {}): CuentaActual {
  return {
    estado: "con_socio",
    email: "ana@club.org",
    socio: { ...socioBase, ...overrides },
  };
}

describe("InicioPage", () => {
  beforeEach(() => {
    getCuentaActualMock.mockReset();
    obtenerContenidoPublicoMock.mockReset();
    obtenerContenidoPublicoMock.mockResolvedValue({
      ok: true,
      contenido: CONTENIDO_PUBLICO_VACIO,
    });
  });

  it("muestra la portada institucional con banner, secciones y estados vacíos reales", async () => {
    getCuentaActualMock.mockResolvedValue({
      estado: "personal",
      email: "persona@club.org",
    });

    render(await InicioPage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Club Deportivo Alsina" }),
    ).toBeInTheDocument();
    expect(screen.getByAltText("Escudo del Club Deportivo Alsina")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /ir a mi espacio personal/i })).toHaveAttribute(
      "href",
      "#acceso-personal",
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "Tu espacio personal" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Últimas noticias" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Próximos eventos" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Fiestas del club" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Novedades" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Publicidades" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Nuestros sponsors" }),
    ).toBeInTheDocument();
    expect(screen.getByAltText("Logo de Tinta Urbana")).toBeInTheDocument();
    expect(screen.getByAltText("Logo de Transporte Desimone")).toBeInTheDocument();
    expect(screen.getByAltText("Logo de Cedric Store")).toBeInTheDocument();
    expect(screen.getByAltText("Logo de Viajes J.J.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /tinta urbana por whatsapp/i })).toHaveAttribute(
      "href",
      "https://wa.me/5493329666728",
    );
    expect(
      screen.getByRole("link", {
        name: /transporte desimone por whatsapp al contacto alternativo/i,
      }),
    ).toHaveAttribute("href", "https://wa.me/5493329308691");
    expect(document.querySelectorAll("main img")).toHaveLength(8);

    expect(screen.getByText("Todavía no hay noticias publicadas")).toBeInTheDocument();
    expect(screen.getByText("Todavía no hay eventos publicados")).toBeInTheDocument();
    expect(screen.getByText("Todavía no hay fiestas publicadas")).toBeInTheDocument();
    expect(screen.getByText("Sin novedades por ahora")).toBeInTheDocument();
    expect(screen.getByText("Sin publicidades por ahora")).toBeInTheDocument();
    expect(document.querySelectorAll("article")).toHaveLength(0);

    for (const href of [
      "/portal",
      "/portal/perfil",
      "/portal/mis-cuotas",
      "/portal/mis-pagos",
      "/portal/beneficios",
    ]) {
      expect(document.querySelector(`a[href="${href}"]`)).toBeNull();
    }
  });

  it("muestra la cuenta personal sin membresía con el CTA para solicitar membresía", async () => {
    getCuentaActualMock.mockResolvedValue({
      estado: "personal",
      email: "persona@club.org",
    });

    render(await InicioPage());

    expect(screen.getAllByText(/club deportivo alsina/i).length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { level: 2, name: "Cuenta personal" })).toBeInTheDocument();
    expect(screen.getByText("persona@club.org")).toBeInTheDocument();
    expect(screen.getByText("Cuenta activa")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Solicitud de membresía" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Sin solicitud")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Solicitar membresía" })).toHaveAttribute(
      "href",
      "/solicitud",
    );
    expect(screen.queryByRole("link", { name: /portal de socios/i })).not.toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    expect(within(nav).getByRole("link", { name: "Inicio" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("link", { name: "Solicitud de membresía" })).toHaveAttribute(
      "href",
      "/solicitud",
    );
    expect(within(nav).queryByRole("link", { name: /mi perfil/i })).not.toBeInTheDocument();
  });

  it("ofrece cerrar sesión desde el menú móvil con el formulario que envía el destino de socio", async () => {
    getCuentaActualMock.mockResolvedValue({ estado: "personal", email: "persona@club.org" });

    render(await InicioPage());

    fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
    const dialog = screen.getByRole("dialog", { name: "Menú" });

    expect(within(dialog).getByRole("button", { name: "Cerrar sesión" })).toBeInTheDocument();
    expect(within(dialog).getByDisplayValue("socio")).toHaveAttribute("name", "destino");
    expect(screen.queryByRole("link", { name: "Cerrar sesión" })).not.toBeInTheDocument();
  });

  it.each(["sin_sesion", "sesion_invalida"] as const)(
    "muestra la portada pública sin redirigir con estado %s",
    async (estado) => {
      getCuentaActualMock.mockResolvedValue({ estado });

      render(await InicioPage());

      expect(
        screen.getByRole("heading", { level: 1, name: "Club Deportivo Alsina" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { level: 2, name: "Ingresá al sitio del club" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "Tu espacio personal" }),
      ).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: /ingresar o crear cuenta/i })).toHaveAttribute(
        "href",
        "#acceso-publico",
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
      expect(within(header).queryByRole("button", { name: "Mi cuenta" })).not.toBeInTheDocument();
      expect(
        within(header).queryByRole("button", { name: "Cerrar sesión" }),
      ).not.toBeInTheDocument();

      const nav = screen.getByRole("navigation", { name: NAV_INSTITUCIONAL });
      expect(within(nav).getByRole("link", { name: "Inicio" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      expect(screen.getAllByText("Sitio institucional").length).toBeGreaterThan(0);

      const main = screen.getByRole("main");
      expect(within(main).getByRole("link", { name: "Ingresar" })).toHaveAttribute(
        "href",
        "/login",
      );
      expect(within(main).getByRole("link", { name: "Crear cuenta" })).toHaveAttribute(
        "href",
        "/crear-cuenta",
      );
      expect(
        screen.getByRole("heading", { level: 2, name: "Últimas noticias" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { level: 2, name: "Nuestros sponsors" }),
      ).toBeInTheDocument();
      expect(screen.getByText("Todavía no hay noticias publicadas")).toBeInTheDocument();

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
    },
  );

  it("muestra el contenido público real para visitantes anónimos", async () => {
    const contenido: ContenidoPublico = {
      noticias: [
        {
          id: "noticia-1",
          titulo: "Noticia pública",
          resumen: "Resumen público de la noticia.",
          cuerpo: "Cuerpo público de la noticia.",
          fecha: "2026-12-20T12:00:00.000Z",
        },
      ],
      eventos: [
        {
          id: "evento-1",
          titulo: "Evento público",
          resumen: "Resumen público del evento.",
          cuerpo: "Cuerpo público del evento.",
          fecha: "2026-12-30",
          hora: "19:00",
          lugar: "Sede del club",
        },
      ],
      fiestas: [
        {
          id: "fiesta-1",
          titulo: "Fiesta pública",
          resumen: "Resumen público de la fiesta.",
          cuerpo: "Cuerpo público de la fiesta.",
          fecha: "2026-12-31",
          hora: "21:00",
          lugar: "Salón del club",
        },
      ],
      novedades: [
        {
          id: "novedad-1",
          titulo: "Novedad pública",
          resumen: "Resumen público de la novedad.",
          cuerpo: "Cuerpo público de la novedad.",
          fecha: "2026-12-27T12:00:00.000Z",
        },
      ],
      publicidades: [
        {
          id: "publicidad-1",
          titulo: "Publicidad pública",
          resumen: "Resumen público de la publicidad.",
          cuerpo: "Cuerpo público de la publicidad.",
          fecha: "2026-12-26T12:00:00.000Z",
          enlace: "https://example.org/auspiciante",
        },
      ],
    };
    getCuentaActualMock.mockResolvedValue({ estado: "sin_sesion" });
    obtenerContenidoPublicoMock.mockResolvedValue({ ok: true, contenido });

    render(await InicioPage());

    expect(screen.getByRole("heading", { level: 3, name: "Noticia pública" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Evento público" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Fiesta pública" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Novedad pública" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Publicidad pública" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Leer más")).toHaveLength(5);
    expect(screen.getByText("Cuerpo público de la fiesta.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /conocer más/i })).toHaveAttribute(
      "href",
      "https://example.org/auspiciante",
    );
    expect(screen.queryByText("Todavía no hay noticias publicadas")).not.toBeInTheDocument();
  });

  it("muestra un aviso honesto si no se puede cargar el contenido público", async () => {
    getCuentaActualMock.mockResolvedValue({ estado: "sin_sesion" });
    obtenerContenidoPublicoMock.mockResolvedValue({ ok: false });

    render(await InicioPage());

    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar las publicaciones");
    expect(
      screen.getByRole("heading", { level: 1, name: "Club Deportivo Alsina" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Nuestros sponsors" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 2, name: "Últimas noticias" }),
    ).not.toBeInTheDocument();
  });

  it("muestra un error seguro sin confundirlo con una cuenta sin membresía", async () => {
    getCuentaActualMock.mockResolvedValue({ estado: "error" });

    render(await InicioPage());

    expect(screen.getByText("No pudimos cargar tu cuenta")).toBeInTheDocument();
    expect(screen.getByText(/tu sesión sigue activa/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Solicitar membresía" })).not.toBeInTheDocument();
    expect(screen.queryByText("Membresía activa")).not.toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    expect(within(nav).getByRole("link", { name: "Inicio" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).queryByRole("link", { name: /solicitud|portal/i })).not.toBeInTheDocument();
  });

  it("muestra la solicitud pendiente sin acceso al portal", async () => {
    getCuentaActualMock.mockResolvedValue(cuentaConSocio({ estado: "pendiente" }));

    render(await InicioPage());

    expect(screen.getByText("Solicitud pendiente")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Solicitud de membresía" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Estado: pendiente")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Solicitar membresía" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Solicitud de membresía" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /portal de socios/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /mi perfil/i })).not.toBeInTheDocument();
  });

  it("muestra el motivo cuando la solicitud fue rechazada", async () => {
    getCuentaActualMock.mockResolvedValue(
      cuentaConSocio({
        estado: "rechazada",
        motivo_rechazo: "Documentación incompleta",
      }),
    );

    render(await InicioPage());

    expect(screen.getByText("Solicitud rechazada")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Solicitud de membresía" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Estado: rechazada")).toBeInTheDocument();
    expect(screen.getByText("Motivo: Documentación incompleta")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Solicitud de membresía" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /portal de socios/i })).not.toBeInTheDocument();
  });

  it("muestra un mensaje alternativo cuando la solicitud rechazada no tiene motivo", async () => {
    getCuentaActualMock.mockResolvedValue(
      cuentaConSocio({ estado: "rechazada", motivo_rechazo: null }),
    );

    render(await InicioPage());

    expect(
      screen.getByText("No se indicó un motivo. Consultá con la administración del club."),
    ).toBeInTheDocument();
  });

  it("explica la expiración y ofrece recuperar la solicitud", async () => {
    getCuentaActualMock.mockResolvedValue(
      cuentaConSocio({ estado: "expirada", confirmado_en: null }),
    );

    render(await InicioPage());

    expect(screen.getByText("Solicitud expirada")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Solicitud de membresía" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Estado: expirada")).toBeInTheDocument();
    expect(
      screen.getByText(
        /el plazo para revisar tu solicitud venció y el dni volvió a quedar disponible/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recuperar solicitud" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Solicitud de membresía" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /portal de socios/i })).not.toBeInTheDocument();
  });

  it("muestra la membresía activa y habilita el portal y Mi perfil", async () => {
    getCuentaActualMock.mockResolvedValue(
      cuentaConSocio({
        estado: "aprobada",
        expira_en: null,
        membresia_estado: "activa",
      }),
    );

    render(await InicioPage());

    expect(screen.getByText("Membresía activa")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Membresía" })).toBeInTheDocument();
    expect(screen.getByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Entrar al portal de socios" })).toHaveAttribute(
      "href",
      "/portal",
    );
    expect(screen.queryByRole("link", { name: "Solicitar membresía" })).not.toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    expect(within(nav).getByRole("link", { name: "Inicio" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).queryByRole("link", { name: /espacio personal/i })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: /portal de socios/i })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: /solicitud/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Mi cuenta" }));
    const region = screen.getByRole("region", { name: REGION_USUARIO });
    expect(within(region).getByRole("link", { name: "Espacio personal" })).toHaveAttribute(
      "href",
      "/portal",
    );
    expect(within(region).getByRole("link", { name: "Mi perfil" })).toHaveAttribute(
      "href",
      "/portal/perfil",
    );
  });

  it.each([
    ["inactiva", "Membresía inactiva"],
    ["baja", "Membresía dada de baja"],
  ] as const)(
    "muestra la membresía %s sin habilitar el acceso al portal",
    async (membresia, label) => {
      getCuentaActualMock.mockResolvedValue(
        cuentaConSocio({
          estado: "aprobada",
          expira_en: null,
          membresia_estado: membresia,
        }),
      );

      render(await InicioPage());

      expect(screen.getByText(label)).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: "Membresía" })).toBeInTheDocument();
      expect(screen.getByText(/tu cuenta personal sigue activa/i)).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /portal de socios/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /mi perfil/i })).not.toBeInTheDocument();

      const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
      expect(within(nav).getByRole("link", { name: "Inicio" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      expect(
        within(nav).queryByRole("link", { name: /solicitud|portal/i }),
      ).not.toBeInTheDocument();
    },
  );
});
