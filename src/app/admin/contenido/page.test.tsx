import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockPaginaAdmin } from "@/test/pagina-admin-fake";
import ContenidoPage from "./page";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const { refreshMock } = vi.hoisted(() => ({ refreshMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  useRouter: () => ({ refresh: refreshMock }),
}));

const PUBLICACION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ACTOR_ID = "10000000-0000-4000-8000-000000000003";

const publicacionEjemplo = {
  id: PUBLICACION_ID,
  tipo: "noticia",
  titulo: "Noticia de prueba",
  resumen: "Resumen de prueba de la noticia.",
  cuerpo: "Cuerpo de prueba de la noticia.",
  estado: "publicado",
  publicado_en: "2026-12-20T12:00:00.000Z",
  publicado_hasta: null,
  fecha_evento: null,
  hora_evento: null,
  lugar: null,
  enlace_externo: null,
  creado_por: ACTOR_ID,
  creado_en: "2026-12-20T12:00:00.000Z",
  actualizado_por: ACTOR_ID,
  actualizado_en: "2026-12-20T12:30:00.000Z",
};

const eventoEjemplo = {
  id: 1,
  publicacion_id: PUBLICACION_ID,
  accion: "publicado",
  actor_user_id: ACTOR_ID,
  detalle: { tipo: "noticia" },
  creado_en: "2026-12-20T12:30:00.000Z",
};

describe("ContenidoPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renderiza el panel de contenido para admin_contenido con filtros y estado vacío", async () => {
    const cliente = mockPaginaAdmin({
      role: "admin_contenido",
      tablas: {
        contenido_publicaciones: [{ data: [], error: null }],
      },
    });

    render(await ContenidoPage());

    expect(screen.getByRole("heading", { name: "Panel de Contenido" })).toBeInTheDocument();
    expect(screen.getByLabelText("Tipo de contenido")).toHaveValue("noticias");
    expect(screen.getByLabelText("Estado")).toHaveValue("");
    expect(screen.getByText("No hay publicaciones en Noticias")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nueva publicación" })).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Secciones de contenido" });
    expect(within(nav).getByRole("link", { name: "Noticias" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).queryByRole("link", { name: /multimedia/i })).not.toBeInTheDocument();
    expect(within(nav).getByText("Próximamente")).toBeInTheDocument();

    expect(cliente.from).toHaveBeenCalledWith("contenido_publicaciones");
    const consulta = cliente.consultas.contenido_publicaciones[0];
    expect(consulta.select).toHaveBeenCalledWith(
      "id,tipo,titulo,resumen,cuerpo,estado,publicado_en,publicado_hasta,fecha_evento,hora_evento,lugar,enlace_externo,creado_por,creado_en,actualizado_por,actualizado_en",
    );
    expect(consulta.eq).toHaveBeenCalledWith("tipo", "noticia");
    expect(consulta.limit).toHaveBeenCalledWith(100);
  });

  it("permite el acceso a admin_general", async () => {
    mockPaginaAdmin({
      role: "admin_general",
      tablas: {
        contenido_publicaciones: [{ data: [], error: null }],
      },
    });

    render(await ContenidoPage());

    expect(screen.getByRole("heading", { name: "Panel de Contenido" })).toBeInTheDocument();
  });

  it.each(["admin_socios", "socio", null])("deniega el acceso al rol %s", async (role) => {
    mockPaginaAdmin({ role });

    await expect(ContenidoPage()).rejects.toThrow("REDIRECT:/admin/login");
  });

  it("deniega el acceso a una sesión de recuperación", async () => {
    mockPaginaAdmin({
      role: "admin_contenido",
      claims: {
        sub: "user-1",
        amr: [{ method: "recovery" }],
        app_metadata: { role: "admin_contenido" },
      },
    });

    await expect(ContenidoPage()).rejects.toThrow("REDIRECT:/admin/login");
  });

  it("deniega el acceso a un administrador bloqueado", async () => {
    mockPaginaAdmin({
      role: "admin_contenido",
      bloqueoData: true,
    });

    await expect(ContenidoPage()).rejects.toThrow("REDIRECT:/admin/login");
  });

  it("muestra publicaciones e historial de auditoría", async () => {
    mockPaginaAdmin({
      role: "admin_contenido",
      tablas: {
        contenido_publicaciones: [{ data: [publicacionEjemplo], error: null }],
        contenido_eventos: [{ data: [eventoEjemplo], error: null }],
      },
    });

    render(await ContenidoPage());

    expect(
      screen.getByRole("heading", { level: 3, name: "Noticia de prueba" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Publicada").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Editar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Despublicar" })).toBeInTheDocument();
    expect(screen.getByText("Historial de cambios (1)")).toBeInTheDocument();
    expect(screen.getByText("Publicación")).toBeInTheDocument();
    expect(screen.getByText(ACTOR_ID)).toBeInTheDocument();
  });

  it("interpreta filtros de sección y estado desde la URL y consulta con ellos", async () => {
    const cliente = mockPaginaAdmin({
      role: "admin_contenido",
      tablas: {
        contenido_publicaciones: [{ data: [], error: null }],
      },
    });

    render(
      await ContenidoPage({
        searchParams: Promise.resolve({ section: "fiestas", estado: "borrador" }),
      }),
    );

    expect(screen.getByLabelText("Tipo de contenido")).toHaveValue("fiestas");
    expect(screen.getByLabelText("Estado")).toHaveValue("borrador");
    expect(screen.getByText("No hay publicaciones en Fiestas")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Limpiar" })).toHaveAttribute(
      "href",
      "/admin/contenido?section=fiestas",
    );

    const nav = screen.getByRole("navigation", { name: "Secciones de contenido" });
    expect(within(nav).getByRole("link", { name: "Fiestas" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    const consulta = cliente.consultas.contenido_publicaciones[0];
    expect(consulta.eq).toHaveBeenCalledWith("tipo", "fiesta");
    expect(consulta.eq).toHaveBeenCalledWith("estado", "borrador");
  });

  it("muestra un error seguro si no se pueden cargar las publicaciones", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const cliente = mockPaginaAdmin({
      role: "admin_contenido",
      tablas: {
        contenido_publicaciones: [
          { data: null, error: { code: "42501", message: "detalle interno secreto" } },
        ],
      },
    });

    try {
      render(await ContenidoPage());

      expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar las publicaciones");
      expect(screen.getByText(/Intentá nuevamente en unos minutos/)).toBeInTheDocument();
      expect(JSON.stringify(consoleError.mock.calls)).not.toContain("detalle interno secreto");
      expect(cliente.from).not.toHaveBeenCalledWith("contenido_eventos");
    } finally {
      consoleError.mockRestore();
    }
  });

  it("muestra las publicaciones aunque falle la carga del historial", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    mockPaginaAdmin({
      role: "admin_contenido",
      tablas: {
        contenido_publicaciones: [{ data: [publicacionEjemplo], error: null }],
        contenido_eventos: [{ data: null, error: { code: "XX000" } }],
      },
    });

    try {
      render(await ContenidoPage());

      expect(
        screen.getByRole("heading", { level: 3, name: "Noticia de prueba" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(
        "No pudimos cargar el historial de cambios.",
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
