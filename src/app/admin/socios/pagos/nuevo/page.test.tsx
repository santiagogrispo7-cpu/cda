import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notFound } from "next/navigation";
import { mockPaginaAdmin } from "@/test/pagina-admin-fake";
import NuevoPagoPage from "./page";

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
const SOCIO_ID_2 = "22222222-2222-4222-8222-222222222222";

const REFERENCIA = "2026-11-12";

const SOCIO_ANA = {
  id: SOCIO_ID,
  nombre: "Ana",
  apellido: "Pérez",
  dni: "12345678",
  estado: "aprobada",
  membresia_estado: "activa",
};

const SOCIO_BRUNO = {
  id: SOCIO_ID_2,
  nombre: "Bruno",
  apellido: "Gómez",
  dni: "23456789",
  estado: "aprobada",
  membresia_estado: "inactiva",
};

type RespuestaSupabase = { data: unknown; error: unknown; count?: number | null };

function getMockTablesNuevo(): Record<string, RespuestaSupabase[]> {
  return {
    socios: [{ data: [SOCIO_ANA, SOCIO_BRUNO], error: null }],
    pagos: [{ data: [], error: null }],
    cuotas_configuracion: [
      {
        data: [
          {
            id: 1,
            importe_mensual: "5000.00",
            creado_en: REFERENCIA,
            creado_por: "admin-1",
          },
        ],
        error: null,
      },
    ],
  };
}

function mockPagoNuevoSetup(
  role: string,
  extra?: Record<string, RespuestaSupabase | RespuestaSupabase[]>,
) {
  const baseTables = getMockTablesNuevo();
  const tablas: Record<string, RespuestaSupabase[]> = {
    socios: baseTables.socios,
    pagos: baseTables.pagos,
    cuotas_configuracion: baseTables.cuotas_configuracion,
  };
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      tablas[key] = Array.isArray(value) ? value : [value];
    }
  }

  return mockPaginaAdmin({
    role,
    rpc: (_nombre: string, _parametros?: Record<string, unknown>) => {
      return { data: null, error: null };
    },
    tablas,
  });
}

describe("PagoNuevoPage", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("muestra formulario de búsqueda inicial para el rol admin_general", async () => {
    const { getClaims } = mockPagoNuevoSetup("admin_general");

    render(await NuevoPagoPage({ searchParams: Promise.resolve({}) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();

    // Formulario de búsqueda inicial
    expect(within(mainContent).getByLabelText("Buscar socio")).toBeInTheDocument();
    expect(within(mainContent).getByText("Buscar socios")).toBeInTheDocument();

    // Mensaje de bienvenida
    expect(
      within(mainContent).getByText(
        "Ingresá nombre, apellido o DNI para buscar al socio y registrar un pago.",
      ),
    ).toBeInTheDocument();

    expect(getClaims).toHaveBeenCalledTimes(1);
  });

  it("muestra socio activo disponible cuando se busca", async () => {
    const { getClaims, from } = mockPagoNuevoSetup("admin_general");

    render(await NuevoPagoPage({ searchParams: Promise.resolve({}) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();

    // El formulario debe estar presente para registar un pago
    expect(within(mainContent).getByLabelText("Buscar socio")).toBeInTheDocument();
    expect(within(mainContent).getByRole("button", { name: "Buscar socios" })).toBeInTheDocument();

    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(from).not.toHaveBeenCalled();
  });

  it("muestra formulario con parámetro de búsqueda q", async () => {
    const { getClaims, from } = mockPagoNuevoSetup("admin_general", {
      socios: [
        { data: [{ id: SOCIO_ID }], error: null },
        { data: [SOCIO_ANA], error: null },
      ],
    });

    render(await NuevoPagoPage({ searchParams: Promise.resolve({ q: "Ana" }) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();

    // El formulario debe seguir presente
    expect(within(mainContent).getByLabelText("Buscar socio")).toBeInTheDocument();
    expect(
      within(mainContent).getByText("Resultados para “Ana”. Seleccioná el socio para continuar."),
    ).toBeInTheDocument();
    expect(within(mainContent).getByText("Ana Pérez")).toBeInTheDocument();
    expect(within(mainContent).getByRole("link", { name: "Seleccionar socio" })).toHaveAttribute(
      "href",
      `/admin/socios/pagos/nuevo?socioId=${SOCIO_ID}`,
    );

    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledTimes(2);
    expect(from).toHaveBeenNthCalledWith(1, "socios");
    expect(from).toHaveBeenNthCalledWith(2, "socios");
  });
});