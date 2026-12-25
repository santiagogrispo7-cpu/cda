import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import SociosPage from "./page";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

const createClientMock = vi.mocked(createClient);

const SOCIO_APROBADO = {
  id: "11111111-1111-4111-8111-111111111111",
  nombre: "Ana",
  apellido: "Pérez",
  dni: "12345678",
  estado: "aprobada",
  membresia_estado: "activa",
  created_at: "2026-12-20T12:00:00.000Z",
};

const SOCIO_PENDIENTE = {
  id: "22222222-2222-4222-8222-222222222222",
  nombre: "Bruno",
  apellido: "Gómez",
  dni: "23456789",
  estado: "pendiente",
  membresia_estado: null,
  created_at: "2026-12-22T12:00:00.000Z",
};

function mockSesion(
  options: {
    role?: string | null;
    claims?: unknown;
    claimsData?: { data: { claims: unknown } | null; error: unknown } | null;
    claimsError?: unknown;
    bloqueoData?: unknown;
    bloqueoError?: unknown;
    bloqueoRejects?: boolean;
    materializacionError?: unknown;
    queryError?: unknown;
    data?: unknown;
  } = {},
) {
  const role = options.role === undefined ? "admin_general" : options.role;
  const defaultClaims = {
    sub: "user-1",
    amr: [{ method: "password" }],
    app_metadata: role === null ? {} : { role },
  };
  const getClaims = vi.fn().mockResolvedValue(
    options.claimsError
      ? { data: null, error: options.claimsError }
      : options.claimsData !== undefined
        ? options.claimsData
        : {
            data: {
              claims: options.claims !== undefined ? options.claims : defaultClaims,
            },
            error: null,
          },
  );

  const rpc = vi.fn().mockImplementation(async (name: string) => {
    if (name === "acceso_administrativo_bloqueado") {
      if (options.bloqueoRejects) throw new Error("fallo con token secreto");
      if (options.bloqueoError !== undefined) {
        return { data: null, error: options.bloqueoError };
      }
      return {
        data: options.bloqueoData === undefined ? false : options.bloqueoData,
        error: null,
      };
    }

    if (name === "materializar_reservas_vencidas") {
      return { data: null, error: options.materializacionError ?? null };
    }

    return { data: null, error: null };
  });

  const order = vi.fn().mockResolvedValue({
    data: options.queryError ? null : (options.data ?? [SOCIO_APROBADO]),
    error: options.queryError ?? null,
  });
  const builder = {
    select: vi.fn(),
    eq: vi.fn(),
    or: vi.fn(),
    order,
  };
  builder.select.mockReturnValue(builder);
  builder.eq.mockReturnValue(builder);
  builder.or.mockReturnValue(builder);
  const from = vi.fn().mockReturnValue(builder);

  createClientMock.mockResolvedValue({ auth: { getClaims }, rpc, from } as never);
  return { getClaims, rpc, from, ...builder };
}

describe("SociosPage", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it.each(["admin_general", "admin_socios"])(
    "muestra el listado separando solicitud y membresía para el rol %s",
    async (role) => {
      const { rpc, from, select, eq, or, order } = mockSesion({ role });

      const element = await SociosPage();
      render(element);

      expect(screen.getByRole("heading", { level: 1, name: "Socios" })).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "Estado de solicitud" })).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "Estado de membresía" })).toBeInTheDocument();

      const enlaceFicha = screen.getByRole("link", { name: "Ana Pérez" });
      expect(enlaceFicha).toHaveAttribute("href", "/admin/socios/11111111-1111-4111-8111-111111111111");
      expect(screen.getByRole("link", { name: "Ver ficha" })).toHaveAttribute(
        "href",
        "/admin/socios/11111111-1111-4111-8111-111111111111",
      );

      const fila = enlaceFicha.closest("tr");
      expect(fila).not.toBeNull();
      const filaDentro = within(fila as HTMLElement);
      expect(filaDentro.getByText("12345678")).toBeInTheDocument();
      expect(filaDentro.getByText("20/12/2026")).toBeInTheDocument();
      expect(filaDentro.getByText("Aprobada")).toBeInTheDocument();
      expect(filaDentro.getByText("Activa")).toBeInTheDocument();
      expect(filaDentro.queryByText("Sin membresía")).not.toBeInTheDocument();

      expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeInTheDocument();
      expect(screen.getByDisplayValue("admin")).toHaveAttribute("name", "destino");
      expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
      expect(rpc).toHaveBeenNthCalledWith(2, "materializar_reservas_vencidas");
      expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(from.mock.invocationCallOrder[0] ?? 0);
      expect(from).toHaveBeenCalledWith("socios");
      expect(select).toHaveBeenCalledWith(
        "id, nombre, apellido, dni, estado, membresia_estado, created_at",
      );
      expect(eq).not.toHaveBeenCalled();
      expect(or).not.toHaveBeenCalled();
      expect(order).toHaveBeenCalledWith("created_at", { ascending: false });
    },
  );

  it.each([
    ["pendiente", "Pendiente", null, "Sin membresía"],
    ["aprobada", "Aprobada", "activa", "Activa"],
    ["rechazada", "Rechazada", null, "Sin membresía"],
    ["expirada", "Expirada", null, "Sin membresía"],
  ])(
    "muestra el estado de solicitud %s como %s y la membresía como %s",
    async (estado, etiqueta, membresia, etiquetaMembresia) => {
      mockSesion({
        data: [{ ...SOCIO_APROBADO, estado, membresia_estado: membresia }],
      });

      render(await SociosPage());

      const fila = screen.getByRole("link", { name: "Ana Pérez" }).closest("tr") as HTMLElement;
      expect(within(fila).getByText(etiqueta)).toBeInTheDocument();
      expect(within(fila).getByText(etiquetaMembresia)).toBeInTheDocument();
    },
  );

  it("muestra los tres estados de membresía en el listado", async () => {
    mockSesion({
      data: [
        { ...SOCIO_APROBADO, id: "11111111-1111-4111-8111-111111111111", nombre: "Ana", membresia_estado: "activa" },
        { ...SOCIO_APROBADO, id: "22222222-2222-4222-8222-222222222222", nombre: "Bruno", membresia_estado: "inactiva" },
        { ...SOCIO_APROBADO, id: "33333333-3333-4333-8333-333333333333", nombre: "Carla", membresia_estado: "baja" },
      ],
    });

    render(await SociosPage());

    const filaAna = screen.getByRole("link", { name: "Ana Pérez" }).closest("tr") as HTMLElement;
    const filaBruno = screen.getByRole("link", { name: "Bruno Pérez" }).closest("tr") as HTMLElement;
    const filaCarla = screen.getByRole("link", { name: "Carla Pérez" }).closest("tr") as HTMLElement;
    expect(within(filaAna).getByText("Activa")).toBeInTheDocument();
    expect(within(filaBruno).getByText("Inactiva")).toBeInTheDocument();
    expect(within(filaCarla).getByText("Baja")).toBeInTheDocument();
  });

  it("habilita el filtro de membresía con los tres estados reales", async () => {
    mockSesion();

    render(await SociosPage());

    const filtroMembresia = screen.getByLabelText("Estado de membresía");
    expect(filtroMembresia).toBeEnabled();
    expect(filtroMembresia).toHaveValue("");

    const opciones = within(filtroMembresia).getAllByRole("option");
    expect(opciones.map((opcion) => opcion.textContent)).toEqual([
      "Todos",
      "Activa",
      "Inactiva",
      "Baja",
    ]);
    expect(screen.queryByText("Sin definir")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/no tiene una estructura para el estado de membresía/i),
    ).not.toBeInTheDocument();
  });

  it("aplica búsqueda normalizada y filtros reales de solicitud y membresía", async () => {
    const { eq, or } = mockSesion();

    render(
      await SociosPage({
        searchParams: Promise.resolve({
          q: "  Ana, (Pérez) ",
          solicitud: "aprobada",
          membresia: "inactiva",
        }),
      }),
    );

    expect(screen.getByLabelText("Buscar")).toHaveValue("Ana Pérez");
    expect(screen.getByLabelText("Estado de solicitud")).toHaveValue("aprobada");
    expect(screen.getByLabelText("Estado de membresía")).toHaveValue("inactiva");
    expect(screen.getByRole("link", { name: "Limpiar" })).toHaveAttribute("href", "/admin/socios");
    expect(eq).toHaveBeenCalledWith("estado", "aprobada");
    expect(eq).toHaveBeenCalledWith("membresia_estado", "inactiva");
    expect(or).toHaveBeenCalledWith(
      "nombre.ilike.%Ana Pérez%,apellido.ilike.%Ana Pérez%,dni.ilike.%Ana Pérez%",
    );
  });

  it("filtra solo por membresía cuando se recibe por URL", async () => {
    const { eq, or } = mockSesion();

    render(await SociosPage({ searchParams: Promise.resolve({ membresia: "baja" }) }));

    expect(screen.getByLabelText("Estado de membresía")).toHaveValue("baja");
    expect(screen.getByRole("link", { name: "Limpiar" })).toHaveAttribute("href", "/admin/socios");
    expect(eq).toHaveBeenCalledTimes(1);
    expect(eq).toHaveBeenCalledWith("membresia_estado", "baja");
    expect(or).not.toHaveBeenCalled();
  });

  it("ignora un valor de membresía recibido como filtro de solicitud", async () => {
    const { eq, or } = mockSesion();

    render(await SociosPage({ searchParams: Promise.resolve({ solicitud: "activa" }) }));

    expect(screen.getByLabelText("Estado de solicitud")).toHaveValue("");
    expect(screen.getByLabelText("Estado de membresía")).toHaveValue("");
    expect(eq).not.toHaveBeenCalled();
    expect(or).not.toHaveBeenCalled();
  });

  it("ignora un valor inválido en el filtro de membresía", async () => {
    const { eq, or } = mockSesion();

    render(await SociosPage({ searchParams: Promise.resolve({ membresia: "aprobada" }) }));

    expect(screen.getByLabelText("Estado de membresía")).toHaveValue("");
    expect(eq).not.toHaveBeenCalled();
    expect(or).not.toHaveBeenCalled();
  });

  it("muestra estados vacíos diferenciando filtros aplicados", async () => {
    mockSesion({ data: [] });
    const vistaSinFiltros = await SociosPage();
    const { unmount } = render(vistaSinFiltros);
    expect(screen.getByText("Todavía no hay socios registrados.")).toBeInTheDocument();
    unmount();

    mockSesion({ data: [] });
    render(await SociosPage({ searchParams: Promise.resolve({ membresia: "baja" }) }));
    expect(
      screen.getByText("No hay socios que coincidan con los filtros seleccionados."),
    ).toBeInTheDocument();
  });

  it("muestra todos los socios devueltos con sus estados propios", async () => {
    mockSesion({ data: [SOCIO_APROBADO, SOCIO_PENDIENTE] });

    render(await SociosPage());

    const filaAprobada = screen.getByRole("link", { name: "Ana Pérez" }).closest("tr") as HTMLElement;
    expect(within(filaAprobada).getByText("Aprobada")).toBeInTheDocument();
    expect(within(filaAprobada).getByText("Activa")).toBeInTheDocument();

    const filaPendiente = screen.getByRole("link", { name: "Bruno Gómez" }).closest("tr") as HTMLElement;
    expect(within(filaPendiente).getByText("Pendiente")).toBeInTheDocument();
    expect(within(filaPendiente).getByText("22/12/2026")).toBeInTheDocument();
    expect(within(filaPendiente).getByText("Sin membresía")).toBeInTheDocument();
  });

  it.each(["admin_contenido", "socio", "admin", "contadora", "secretaria", "desconocido"])(
    "redirige al login administrativo si el rol es %s",
    async (role) => {
      const { rpc, from } = mockSesion({ role });

      await expect(SociosPage()).rejects.toThrow("REDIRECT:/admin/login");
      expect(rpc).not.toHaveBeenCalled();
      expect(from).not.toHaveBeenCalled();
    },
  );

  it("redirige si falta el rol en app_metadata", async () => {
    const { rpc, from } = mockSesion({ role: null });

    await expect(SociosPage()).rejects.toThrow("REDIRECT:/admin/login");
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it("redirige si getClaims devuelve un error", async () => {
    const { rpc, from } = mockSesion({ claimsError: { message: "sesión inválida" } });

    await expect(SociosPage()).rejects.toThrow("REDIRECT:/admin/login");
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it.each([
    [
      "una sesión de recuperación",
      { claims: { sub: "user-1", amr: [{ method: "recovery" }], app_metadata: { role: "admin_general" } } },
    ],
    [
      "una AMR inválida",
      { claims: { sub: "user-1", amr: [], app_metadata: { role: "admin_general" } } },
    ],
    ["una sesión ausente", { claimsData: { data: null, error: null } }],
  ])("redirige sin consultar socios con %s", async (_caso, options) => {
    const { rpc, from } = mockSesion(options);

    await expect(SociosPage()).rejects.toThrow("REDIRECT:/admin/login");
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it("redirige si el acceso administrativo está bloqueado", async () => {
    const { rpc, from } = mockSesion({ bloqueoData: true });

    await expect(SociosPage()).rejects.toThrow("REDIRECT:/admin/login");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).not.toHaveBeenCalled();
  });

  it.each([
    ["un error de la RPC de bloqueo", { bloqueoError: { message: "token secreto", status: 500 } }],
    ["una respuesta no booleana", { bloqueoData: null }],
    ["una excepción de la RPC de bloqueo", { bloqueoRejects: true }],
  ])("redirige sin consultar socios ante %s", async (_caso, options) => {
    const { rpc, from } = mockSesion(options);

    await expect(SociosPage()).rejects.toThrow("REDIRECT:/admin/login");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).not.toHaveBeenCalled();
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });

  it("muestra error si falla la materialización sin consultar socios", async () => {
    const { from } = mockSesion({ materializacionError: { message: "error de base" } });

    render(await SociosPage());

    expect(
      screen.getByText("No pudimos cargar los socios. Intentá nuevamente en unos minutos."),
    ).toBeInTheDocument();
    expect(from).not.toHaveBeenCalled();
  });

  it("muestra error si falla la consulta o llegan filas inválidas", async () => {
    mockSesion({ queryError: { message: "error de base" } });
    const vistaError = await SociosPage();
    const { unmount } = render(vistaError);
    expect(
      screen.getByText("No pudimos cargar los socios. Intentá nuevamente en unos minutos."),
    ).toBeInTheDocument();
    unmount();

    mockSesion({ data: [{ ...SOCIO_APROBADO, estado: "activa" }] });
    const vistaSolicitudInvalida = await SociosPage();
    const vista1 = render(vistaSolicitudInvalida);
    expect(
      screen.getByText("No pudimos cargar los socios. Intentá nuevamente en unos minutos."),
    ).toBeInTheDocument();
    vista1.unmount();

    mockSesion({ data: [{ ...SOCIO_APROBADO, membresia_estado: "aprobada" }] });
    render(await SociosPage());
    expect(
      screen.getByText("No pudimos cargar los socios. Intentá nuevamente en unos minutos."),
    ).toBeInTheDocument();
  });
});
