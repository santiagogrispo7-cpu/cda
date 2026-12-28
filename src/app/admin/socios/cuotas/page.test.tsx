import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COLUMNAS_CUOTA_ADMIN } from "@/features/cuotas/admin-cuotas";
import { formatearFecha } from "@/lib/formatting/fecha";
import { formatearMoneda } from "@/lib/formatting/moneda";
import { formatearPeriodo } from "@/lib/formatting/periodo";
import { mockPaginaAdmin } from "@/test/pagina-admin-fake";
import CuotasPage from "./page";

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

function texto(valor: string): string {
  return valor.replace(/\s+/g, " ").trim();
}

function textoMoneda(valor: string): string {
  return texto(formatearMoneda(valor));
}

const SOCIO_ID = "11111111-1111-4111-8111-111111111111";
const SOCIO_ID_2 = "22222222-2222-4222-8222-222222222222";
const CUOTA_PENDIENTE_ID = "33333333-3333-4333-8333-333333333333";
const CUOTA_VENCIDA_ID = "44444444-4444-4444-8444-444444444444";
const CUOTA_PARCIAL_ID = "55555555-5555-4555-8555-555555555555";
const CUOTA_PAGADA_ID = "66666666-6666-4666-8666-666666666666";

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

function filaCuota(
  id: string,
  periodo: string,
  campos: {
    socioId?: string;
    importe?: string | number;
    estado?: string;
  } = {},
) {
  return {
    id,
    socio_id: campos.socioId ?? SOCIO_ID,
    periodo,
    importe: campos.importe ?? "5000.00",
    fecha_vencimiento: `${periodo}-10`,
    fecha_gracia_hasta: `${periodo}-15`,
    estado: campos.estado ?? "pendiente",
    creada_en: `${periodo}-01T10:00:00.000Z`,
    actualizada_en: `${periodo}-01T10:00:00.000Z`,
  };
}

const CUOTA_PENDIENTE = filaCuota(CUOTA_PENDIENTE_ID, "2026-11");
const CUOTA_VENCIDA = filaCuota(CUOTA_VENCIDA_ID, "2026-08", { socioId: SOCIO_ID_2 });
const CUOTA_PARCIAL = filaCuota(CUOTA_PARCIAL_ID, "2026-09");
const CUOTA_PAGADA = filaCuota(CUOTA_PAGADA_ID, "2026-10", {
  socioId: SOCIO_ID_2,
  importe: "3000.00",
});

function mockCuotas(opciones: Parameters<typeof mockPaginaAdmin>[0] = {}) {
  const rpcPagina = opciones.rpc;
  return mockPaginaAdmin({
    ...opciones,
    rpc: (nombre, parametros) => {
      if (rpcPagina) return rpcPagina(nombre, parametros);
      if (nombre === "actualizar_cuotas_vencidas") {
        return {
          data: { fecha_referencia: REFERENCIA, actualizadas: 0 },
          error: null,
        };
      }
      return { data: null, error: null };
    },
  });
}

function tablasListado() {
  return {
    cuotas: [
      {
        data: [CUOTA_PENDIENTE, CUOTA_VENCIDA, CUOTA_PARCIAL, CUOTA_PAGADA],
        error: null,
        count: 45,
      },
    ],
    socios: [{ data: [SOCIO_ANA, SOCIO_BRUNO], error: null }],
    pago_aplicaciones: [
      {
        data: [
          { cuota_id: CUOTA_PARCIAL_ID, importe: "1500.25" },
          { cuota_id: CUOTA_PAGADA_ID, importe: "3000.00" },
        ],
        error: null,
      },
    ],
  };
}

describe("CuotasPage", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it.each(["admin_general", "admin_socios"])(
    "lista las cuotas con estado calculado desde la fecha de referencia para el rol %s",
    async (role) => {
      const { getClaims, rpc, from, consultas } = mockCuotas({
        role,
        tablas: tablasListado(),
      });

      render(await CuotasPage());

      expect(screen.getByRole("heading", { level: 1, name: "Cuotas" })).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "Socio" })).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "Período" })).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "Importe" })).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "Pagado" })).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "Saldo pendiente" })).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "Vencimiento" })).toBeInTheDocument();
      expect(screen.getByRole("columnheader", { name: "Estado" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Registrar pago" })).toHaveAttribute(
        "href",
        "/admin/socios/pagos/nuevo",
      );

      expect(getClaims).toHaveBeenCalledTimes(1);
      expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
      expect(rpc).toHaveBeenNthCalledWith(2, "actualizar_cuotas_vencidas");
      expect(getClaims.mock.invocationCallOrder[0]).toBeLessThan(
        rpc.mock.invocationCallOrder[0],
      );
      expect(rpc.mock.invocationCallOrder[1]).toBeLessThan(
        from.mock.invocationCallOrder[0],
      );
      expect(from).toHaveBeenCalledWith("cuotas");
      expect(from).toHaveBeenCalledWith("socios");
      expect(from).toHaveBeenCalledWith("pago_aplicaciones");
      expect(consultas.cuotas?.[0]?.select).toHaveBeenCalledWith(COLUMNAS_CUOTA_ADMIN, {
        count: "exact",
      });
      expect(consultas.cuotas?.[0]?.order).toHaveBeenNthCalledWith(1, "periodo", {
        ascending: false,
      });
      expect(consultas.cuotas?.[0]?.order).toHaveBeenNthCalledWith(2, "creada_en", {
        ascending: false,
      });
      expect(consultas.cuotas?.[0]?.order).toHaveBeenNthCalledWith(3, "id", {
        ascending: false,
      });
      expect(consultas.cuotas?.[0]?.range).toHaveBeenCalledWith(0, 19);

      const filaPendiente = screen.getByText(formatearPeriodo("2026-11")).closest("tr");
      expect(filaPendiente).not.toBeNull();
      const pendiente = within(filaPendiente as HTMLElement);
      expect(pendiente.getByRole("link", { name: "Ana Pérez" })).toHaveAttribute(
        "href",
        `/admin/socios/${SOCIO_ID}`,
      );
      expect(pendiente.getByText("DNI 12345678")).toBeInTheDocument();
      expect(pendiente.getByText(formatearFecha("2026-11-10"))).toBeInTheDocument();
      expect(pendiente.getAllByText(textoMoneda("5000.00"))).toHaveLength(2);
      expect(pendiente.getByText(textoMoneda("0.00"))).toBeInTheDocument();
      expect(pendiente.getByText("Pendiente")).toBeInTheDocument();
      expect(pendiente.getByRole("link", { name: "Ver historial" })).toHaveAttribute(
        "href",
        `/admin/socios/cuotas/${CUOTA_PENDIENTE_ID}`,
      );

      const filaVencida = screen.getByText(formatearPeriodo("2026-08")).closest("tr");
      expect(filaVencida).not.toBeNull();
      const vencida = within(filaVencida as HTMLElement);
      expect(vencida.getByRole("link", { name: "Bruno Gómez" })).toHaveAttribute(
        "href",
        `/admin/socios/${SOCIO_ID_2}`,
      );
      expect(vencida.getByText("DNI 23456789")).toBeInTheDocument();
      expect(vencida.getByText("Vencida")).toBeInTheDocument();
      expect(vencida.getByRole("link", { name: "Ver historial" })).toHaveAttribute(
        "href",
        `/admin/socios/cuotas/${CUOTA_VENCIDA_ID}`,
      );

      const filaParcial = screen.getByText(formatearPeriodo("2026-09")).closest("tr");
      expect(filaParcial).not.toBeNull();
      const parcial = within(filaParcial as HTMLElement);
      expect(parcial.getByText(textoMoneda("5000.00"))).toBeInTheDocument();
      expect(parcial.getByText(textoMoneda("1500.25"))).toBeInTheDocument();
      expect(parcial.getByText(textoMoneda("3499.75"))).toBeInTheDocument();
      expect(parcial.getByText("Vencida")).toBeInTheDocument();

      const filaPagada = screen.getByText(formatearPeriodo("2026-10")).closest("tr");
      expect(filaPagada).not.toBeNull();
      const pagada = within(filaPagada as HTMLElement);
      expect(pagada.getAllByText(textoMoneda("3000.00"))).toHaveLength(2);
      expect(pagada.getByText(textoMoneda("0.00"))).toBeInTheDocument();
      expect(pagada.getByText("Paga")).toBeInTheDocument();

      expect(screen.getByText("Página 1 de 3")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Siguiente" })).toHaveAttribute(
        "href",
        "/admin/socios/cuotas?pagina=2",
      );
      expect(screen.queryByRole("link", { name: "Anterior" })).not.toBeInTheDocument();
    },
  );

  it("muestra cuotas con importes numéricos devueltos por PostgREST", async () => {
    mockCuotas({
      role: "admin_general",
      tablas: {
        cuotas: [
          {
            data: [filaCuota(CUOTA_PENDIENTE_ID, "2026-11", { importe: 25000 })],
            error: null,
            count: 1,
          },
        ],
        socios: [{ data: [SOCIO_ANA], error: null }],
        pago_aplicaciones: [
          {
            data: [{ cuota_id: CUOTA_PENDIENTE_ID, importe: 2500.5 }],
            error: null,
          },
        ],
      },
    });

    render(await CuotasPage());

    const mainContent = screen.getByRole("main");
    expect(mainContent).toHaveTextContent(/25\.000,00/);
    expect(mainContent).toHaveTextContent(/2\.500,50/);
    expect(mainContent).toHaveTextContent(/22\.499,50/);
    expect(mainContent).not.toHaveTextContent("No pudimos cargar las cuotas.");
  });

  it("aplica filtros válidos, muestra el aviso de socio y conserva filtros en la paginación", async () => {
    const { from, consultas } = mockCuotas({
      role: "admin_socios",
      tablas: {
        socios: [
          { data: [{ id: SOCIO_ID }], error: null },
          { data: [SOCIO_ANA], error: null },
        ],
        cuotas: [
          { data: [filaCuota(CUOTA_VENCIDA_ID, "2026-08")], error: null, count: 45 },
        ],
        pago_aplicaciones: [{ data: [], error: null }],
      },
    });

    const { container } = render(
      await CuotasPage({
        searchParams: Promise.resolve({
          q: "  Ana ",
          periodo: "2026-11",
          estado: "vencida",
          socioId: SOCIO_ID,
          pagina: "2",
        }),
      }),
    );

    expect(screen.getByLabelText("Buscar socio")).toHaveValue("Ana");
    expect(screen.getByLabelText("Período")).toHaveValue("2026-11");
    expect(screen.getByLabelText("Estado")).toHaveValue("vencida");
    expect(container.querySelector('input[type="hidden"][name="socioId"]')).toHaveValue(
      SOCIO_ID,
    );
    expect(screen.getByRole("link", { name: "Limpiar" })).toHaveAttribute(
      "href",
      "/admin/socios/cuotas",
    );

    expect(screen.getByText(/Mostrando solo las cuotas del socio seleccionado/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Quitar filtro de socio" })).toHaveAttribute(
      "href",
      "/admin/socios/cuotas?q=Ana&periodo=2026-11&estado=vencida",
    );

    expect(from.mock.calls.map(([tabla]) => tabla)).toEqual([
      "socios",
      "cuotas",
      "socios",
      "pago_aplicaciones",
    ]);
    expect(consultas.socios?.[0]?.select).toHaveBeenCalledWith("id");
    expect(consultas.socios?.[0]?.or).toHaveBeenCalledWith(
      "nombre.ilike.%Ana%,apellido.ilike.%Ana%,dni.ilike.%Ana%",
    );
    expect(consultas.socios?.[0]?.limit).not.toHaveBeenCalled();
    expect(consultas.cuotas?.[0]?.eq).toHaveBeenCalledWith("periodo", "2026-11");
    expect(consultas.cuotas?.[0]?.eq).toHaveBeenCalledWith("estado", "vencida");
    expect(consultas.cuotas?.[0]?.eq).toHaveBeenCalledWith("socio_id", SOCIO_ID);
    expect(consultas.cuotas?.[0]?.in).toHaveBeenCalledWith("socio_id", [SOCIO_ID]);
    expect(consultas.cuotas?.[0]?.range).toHaveBeenCalledWith(20, 39);

    expect(screen.getByText("Página 2 de 3")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Anterior" })).toHaveAttribute(
      "href",
      `/admin/socios/cuotas?q=Ana&periodo=2026-11&estado=vencida&socioId=${SOCIO_ID}`,
    );
    expect(screen.getByRole("link", { name: "Siguiente" })).toHaveAttribute(
      "href",
      `/admin/socios/cuotas?q=Ana&periodo=2026-11&estado=vencida&socioId=${SOCIO_ID}&pagina=3`,
    );

    const fila = screen.getByText(formatearPeriodo("2026-08")).closest("tr") as HTMLElement;
    expect(within(fila).getByRole("link", { name: "Ana Pérez" })).toBeInTheDocument();
    expect(within(fila).getByText("Vencida")).toBeInTheDocument();
  });

  it("ignora filtros inválidos recibidos por URL", async () => {
    const { consultas } = mockCuotas({
      tablas: {
        cuotas: [{ data: [], error: null, count: 0 }],
      },
    });

    render(
      await CuotasPage({
        searchParams: Promise.resolve({
          periodo: "2026-13",
          estado: "desconocido",
          socioId: "no-es-uuid",
          pagina: "abc",
        }),
      }),
    );

    expect(screen.getByLabelText("Período")).toHaveValue("");
    expect(screen.getByLabelText("Estado")).toHaveValue("");
    expect(screen.queryByRole("link", { name: "Limpiar" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Mostrando solo las cuotas/)).not.toBeInTheDocument();
    expect(consultas.cuotas?.[0]?.eq).not.toHaveBeenCalled();
    expect(consultas.cuotas?.[0]?.in).not.toHaveBeenCalled();
    expect(consultas.cuotas?.[0]?.range).toHaveBeenCalledWith(0, 19);
  });

  it("muestra estados vacíos diferenciando filtros aplicados", async () => {
    mockCuotas({
      tablas: {
        cuotas: [{ data: [], error: null, count: 0 }],
      },
    });
    const sinFiltros = render(await CuotasPage());
    expect(screen.getByText("Todavía no se generaron cuotas.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Limpiar" })).not.toBeInTheDocument();
    sinFiltros.unmount();

    mockCuotas({
      tablas: {
        cuotas: [{ data: [], error: null, count: 0 }],
      },
    });
    render(
      await CuotasPage({
        searchParams: Promise.resolve({ estado: "pagada" }),
      }),
    );
    expect(
      screen.getByText("No hay cuotas que coincidan con los filtros seleccionados."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Limpiar" })).toBeInTheDocument();
  });

  it.each([
    [
      "un error de la RPC de actualización",
      { rpc: () => ({ data: null, error: { message: "fallo base" } }) },
    ],
    [
      "una respuesta inválida de la RPC de actualización",
      { rpc: () => ({ data: { fecha_referencia: "inválida", actualizadas: -1 }, error: null }) },
    ],
    [
      "una excepción de la RPC de actualización",
      {
        rpc: () => {
          throw new Error("excepción de base");
        },
      },
    ],
  ])("muestra error y no consulta cuotas ante %s", async (_caso, opciones) => {
    const { from } = mockCuotas(opciones);

    render(await CuotasPage());

    expect(
      screen.getByText("No pudimos cargar las cuotas. Intentá nuevamente en unos minutos."),
    ).toBeInTheDocument();
    expect(from).not.toHaveBeenCalled();
    expect(screen.queryByText("Todavía no se generaron cuotas.")).not.toBeInTheDocument();
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("excepción de base");
  });

  it("muestra error si falla el listado de cuotas", async () => {
    const { from } = mockCuotas({
      tablas: {
        cuotas: [{ data: null, error: { code: "08006", message: "error de base" } }],
      },
    });

    render(await CuotasPage());

    expect(
      screen.getByText("No pudimos cargar las cuotas. Intentá nuevamente en unos minutos."),
    ).toBeInTheDocument();
    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("cuotas");
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("error de base");
  });

  it.each(["admin_contenido", "socio", "admin", "contadora", "secretaria", "desconocido"])(
    "redirige al login administrativo si el rol es %s",
    async (role) => {
      const { rpc, from } = mockCuotas({ role });

      await expect(CuotasPage()).rejects.toThrow("REDIRECT:/admin/login");
      expect(rpc).not.toHaveBeenCalled();
      expect(from).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["rol ausente", { role: null }],
    ["error de sesión", { claimsError: { message: "sesión inválida" } }],
    [
      "sesión de recuperación",
      {
        claims: {
          sub: "user-1",
          amr: [{ method: "recovery" }],
          app_metadata: { role: "admin_general" },
        },
      },
    ],
    [
      "AMR inválida",
      {
        claims: { sub: "user-1", amr: [], app_metadata: { role: "admin_general" } },
      },
    ],
    ["sesión ausente", { claimsData: { data: null, error: null } }],
  ])("redirige sin consultar cuotas con %s", async (_caso, opciones) => {
    const { rpc, from } = mockCuotas(opciones);

    await expect(CuotasPage()).rejects.toThrow("REDIRECT:/admin/login");
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it("redirige sin consultar cuotas si el acceso administrativo está bloqueado", async () => {
    const { rpc, from } = mockCuotas({ bloqueoData: true });

    await expect(CuotasPage()).rejects.toThrow("REDIRECT:/admin/login");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).not.toHaveBeenCalled();
  });

  it.each([
    ["un error de la RPC de bloqueo", { bloqueoError: { message: "token secreto", status: 500 } }],
    ["una respuesta no booleana", { bloqueoData: null }],
    ["una excepción de la RPC de bloqueo", { bloqueoRejects: true }],
  ])("redirige sin consultar cuotas ante %s", async (_caso, opciones) => {
    const { rpc, from } = mockCuotas(opciones);

    await expect(CuotasPage()).rejects.toThrow("REDIRECT:/admin/login");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).not.toHaveBeenCalled();
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });
});
