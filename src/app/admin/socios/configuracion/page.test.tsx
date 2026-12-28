import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatearMoneda } from "@/lib/formatting/moneda";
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
  usePathname: () => "/admin/socios/configuracion",
  useSearchParams: () => new URLSearchParams(),
}));

const ADMIN_ID = "55555555-5555-4555-8555-555555555555";

const ACTUALIZADO_EN = "2026-12-01T10:00:00.000Z";

type RespuestaSupabase = { data: unknown; error: unknown; count?: number | null };

function textoMoneda(valor: string): string {
  return formatearMoneda(valor).replace(/\s+/g, " ");
}

function getMockTablesConfig(): Record<string, RespuestaSupabase[]> {
  return {
    cuotas_configuracion: [
      {
        data: {
          importe_mensual: "5000.00",
          actualizado_en: ACTUALIZADO_EN,
          actualizado_por: ADMIN_ID,
        },
        error: null,
      },
    ],
  };
}

function mockConfigSetup(
  role: string,
  extra?: Record<string, RespuestaSupabase | RespuestaSupabase[]>,
) {
  const baseTables = getMockTablesConfig();
  const tablas: Record<string, RespuestaSupabase[]> = {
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

    render(await ConfiguracionPage());

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();
    expect(mainContent).toHaveTextContent("Configuración de cuotas");
    expect(screen.getByText("Importe vigente")).toBeInTheDocument();
    expect(screen.getByText(textoMoneda("5000.00"))).toBeInTheDocument();
    expect(screen.getByText(`Administrador (${ADMIN_ID})`)).toBeInTheDocument();

    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("cuotas_configuracion");
  });

  it("muestra configuración con importe mensual numérico devuelto por PostgREST", async () => {
    mockConfigSetup("admin_general", {
      cuotas_configuracion: {
        data: {
          importe_mensual: 25000,
          actualizado_en: ACTUALIZADO_EN,
          actualizado_por: ADMIN_ID,
        },
        error: null,
        count: null,
      },
    });

    render(await ConfiguracionPage());

    expect(screen.getByText(textoMoneda("25000.00"))).toBeInTheDocument();
    expect(screen.getByText(`Administrador (${ADMIN_ID})`)).toBeInTheDocument();
    expect(
      screen.queryByText(
        "No pudimos cargar la configuración de cuotas. Intentá nuevamente en unos minutos.",
      ),
    ).not.toBeInTheDocument();
  });

  it("redirige cuando el rol no tiene permiso admin_contenido", async () => {
    const { rpc, from } = mockConfigSetup("admin_contenido");

    await expect(ConfiguracionPage()).rejects.toThrow("REDIRECT:/admin/login");

    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it("muestra error cuando falla el cargue de configuración", async () => {
    const { rpc } = mockConfigSetup("admin_general", {
      cuotas_configuracion: { data: null, error: { message: "fallo base" }, count: null },
    });

    render(await ConfiguracionPage());

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();
    expect(mainContent).toHaveTextContent(
      "No pudimos cargar la configuración de cuotas. Intentá nuevamente en unos minutos.",
    );

    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("muestra estado cuando no hay datos de configuración", async () => {
    const { from } = mockConfigSetup("admin_general", {
      cuotas_configuracion: { data: null, error: null, count: null },
    });

    render(await ConfiguracionPage());

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();
    expect(screen.getByText("Sin configurar")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    expect(from).toHaveBeenCalledWith("cuotas_configuracion");
  });
});
