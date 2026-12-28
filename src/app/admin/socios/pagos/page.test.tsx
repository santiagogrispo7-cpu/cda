import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notFound } from "next/navigation";
import { mockPaginaAdmin } from "@/test/pagina-admin-fake";
import PagosPage from "./page";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND");
  }),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const SOCIO_ID = "11111111-1111-4111-8111-111111111111";
const PAGO_ID = "44444444-4444-4444-8444-444444444444";

const REFERENCIA = "2026-11-12";

const SOCIO_ANA = {
  id: SOCIO_ID,
  nombre: "Ana",
  apellido: "Pérez",
  dni: "12345678",
  estado: "aprobada",
  membresia_estado: "activa",
};

function pagoBasico(overrides: { fechaPago?: string; importe?: string | number } = {}) {
  return {
    id: PAGO_ID,
    socio_id: SOCIO_ID,
    importe: overrides.importe ?? "5000.00",
    fecha_pago: overrides.fechaPago ?? REFERENCIA,
    observaciones: "Pago en efectivo",
    registrado_por: "admin-1",
    creado_en: `${REFERENCIA}T15:00:00.000Z`,
    anulado_en: null,
    anulado_por: null,
    motivo_anulacion: null,
  };
}

type RespuestaSupabase = { data: unknown; error: unknown; count?: number | null };

function getMockTablesPagoList(overrides?: { pagos?: RespuestaSupabase }): Record<string, RespuestaSupabase[]> {
  const pagosDefault: RespuestaSupabase = { data: [], error: null, count: 0 };
  const pagos = overrides?.pagos ?? pagosDefault;

  return {
    pagos: [pagos],
    socios: [{ data: [SOCIO_ANA], error: null }],
    pago_aplicaciones: [{ data: [], error: null }],
  };
}

function mockPagoPageSetup(role: string, overrides?: { pagos?: RespuestaSupabase }) {
  const baseTables = getMockTablesPagoList(overrides);
  const tablas: Record<string, RespuestaSupabase[]> = {
    pagos: baseTables.pagos,
    socios: baseTables.socios,
    pago_aplicaciones: baseTables.pago_aplicaciones,
  };

  return mockPaginaAdmin({
    role,
    rpc: (_nombre: string, _parametros?: Record<string, unknown>) => {
      return { data: null, error: null };
    },
    tablas,
  });
}

describe("PagosPage", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("muestra lista vacía de pagos para el rol admin_general", async () => {
    const { getClaims } = mockPagoPageSetup("admin_general");

    render(await PagosPage({ searchParams: Promise.resolve({}) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();

    // El texto de lista vacía está dentro de main
    expect(mainContent).toHaveTextContent("Todavía no se registraron pagos.");

    expect(getClaims).toHaveBeenCalledTimes(1);
  });

  it("muestra pagos con datos", async () => {
    const { getClaims, from, rpc } = mockPagoPageSetup("admin_general", {
      pagos: { data: [pagoBasico()], error: null, count: 1 },
    });

    render(await PagosPage({ searchParams: Promise.resolve({}) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();

    // Verificar que el heading "Pagos" está en la página
    expect(screen.getByRole("heading", { level: 1, name: "Pagos" })).toBeInTheDocument();
    expect(screen.getByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver detalle" })).toHaveAttribute(
      "href",
      `/admin/socios/pagos/${PAGO_ID}`,
    );

    // Verificar claims y from
    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("pagos");
    expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
  });

  it("muestra pagos con importes numéricos devueltos por PostgREST", async () => {
    mockPagoPageSetup("admin_general", {
      pagos: { data: [pagoBasico({ importe: 5200 })], error: null, count: 1 },
    });

    render(await PagosPage({ searchParams: Promise.resolve({}) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();
    expect(screen.getByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver detalle" })).toHaveAttribute(
      "href",
      `/admin/socios/pagos/${PAGO_ID}`,
    );
    expect(
      within(mainContent).getByRole("table", { name: "Historial de pagos" }),
    ).toHaveTextContent(/5\.200,00/);
    expect(mainContent).not.toHaveTextContent("No pudimos cargar los pagos.");
  });

  it("muestra alerta cuando error al cargar pagos", async () => {
    const { rpc } = mockPagoPageSetup("admin_general", {
      pagos: { data: null, error: { message: "fallo base" }, count: null },
    });

    render(await PagosPage({ searchParams: Promise.resolve({}) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();

    // El mensaje de error aparece en main - verificar textContent completo
    const mainText = mainContent.textContent || "";
    expect(mainText).toContain("No pudimos cargar los pagos.");

    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("muestra estado vacío cuando no hay pagos", async () => {
    const { from } = mockPagoPageSetup("admin_general", {
      pagos: { data: [], error: null, count: 0 },
    });

    render(await PagosPage({ searchParams: Promise.resolve({}) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();

    expect(mainContent).toHaveTextContent("Todavía no se registraron pagos.");

    expect(from).toHaveBeenCalledWith("pagos");
  });
});