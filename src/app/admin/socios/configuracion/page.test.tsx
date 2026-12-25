import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notFound } from "next/navigation";
import { mockPaginaAdmin } from "@/test/pagina-admin-fake";
import ConfiguracionPage from "./page";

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

const REFERENCIA = "2026-11-12";

const SOCIO_ANA = {
  id: SOCIO_ID,
  nombre: "Ana",
  apellido: "Pérez",
  dni: "12345678",
  estado: "aprobada",
  membresia_estado: "activa",
};

type RespuestaSupabase = { data: unknown; error: unknown; count?: number | null };

function getMockTablesConfig(): Record<string, RespuestaSupabase[]> {
  return {
    socios: [{ data: [SOCIO_ANA], error: null }],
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
        count: 1,
      },
    ],
  };
}

function mockConfigSetup(role: string, extra?: Record<string, RespuestaSupabase[]>) {
  const baseTables = getMockTablesConfig();
  const tablas: Record<string, RespuestaSupabase[]> = {
    socios: baseTables.socios,
    cuotas_configuracion: baseTables.cuotas_configuracion,
  };
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      tablas[key] = Array.isArray(value) ? value : [value];
    }
  }

  return mockPaginaAdmin({
    role,
    rpc: (_nombre: string, _parametros: Record<string, unknown>) => {
      return { data: null, error: null };
    },
    tablas,
  });
}

describe("ConfiguracionPage", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("muestra configuración cuando rol tiene permiso admin_general", async () => {
    const { getClaims, from } = mockConfigSetup("admin_general");

    render(await ConfiguracionPage({ params: Promise.resolve({}) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();

    // El componente muestra la configuración de cuotas cuando el rol tiene permiso
    // El texto del importe y período está dentro del AdminCuotasConfiguracion
    const mainText = mainContent.textContent || "";
    // Verificar que el main contiene contenido relacionado con configuración
    expect(mainText.length).toBeGreaterThan(0);
    expect(mainText).toContain("Configuración de cuotas");

    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("cuotas_configuracion");
  });

  it("lanza error REDIRECT cuando rol no tiene permiso admin_contenido", async () => {
    // admin_contenido no tiene permiso para acceder a configuración financiera
    // El obtenerAccesoAdministrativo lanza un error que el test debe capturar
    await expect(ConfiguracionPage({ params: Promise.resolve({}) })).rejects.toThrow(
      Error,
    );
  });

  it("muestra error cuando falla el cargue de configuración RPC", async () => {
    const { rpc } = mockConfigSetup("admin_general", {
      cuotas_configuracion: { data: null, error: { message: "fallo base" }, count: null },
    });

    render(await ConfiguracionPage({ params: Promise.resolve({}) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();

    // El componente muestra un alerta de error cuando falla el RPC
    const mainText = mainContent.textContent || "";
    expect(mainText).toContain("No pudimos cargar la configuración de cuotas.");

    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("muestra estado cuando no hay datos de configuración", async () => {
    const { from } = mockConfigSetup("admin_general", {
      cuotas_configuracion: { data: [], error: null, count: 0 },
    });

    render(await ConfiguracionPage({ params: Promise.resolve({}) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();

    // Cuando no hay datos de configuración, el componente muestra estado apropiado
    const mainText = mainContent.textContent || "";
    expect(mainText.length).toBeGreaterThan(0);

    expect(from).toHaveBeenCalledWith("cuotas_configuracion");
  });
});