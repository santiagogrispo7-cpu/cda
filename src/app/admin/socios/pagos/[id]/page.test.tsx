import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notFound } from "next/navigation";
import { formatearFecha, formatearFechaHora } from "@/lib/formatting/fecha";
import { formatearMoneda } from "@/lib/formatting/moneda";
import { mockPaginaAdmin } from "@/test/pagina-admin-fake";
import type { RespuestaSupabase } from "@/test/supabase-fake";
import PagoDetallePage from "./page";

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
const CUOTA_ID = "33333333-3333-4333-8333-333333333333";
const PAGO_ID = "44444444-4444-4444-8444-444444444444";
const ID_AUSENTE = "99999999-9999-4999-8999-999999999999";

const REFERENCIA = "2026-11-12";
const CREADO_EN = `${REFERENCIA}T15:00:00.000Z`;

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
    creado_en: CREADO_EN,
    anulado_en: null,
    anulado_por: null,
    motivo_anulacion: null,
  };
}

function cuotaBasica(
  overrides: { socioId?: string; periodo?: string; importe?: string; estado?: string } = {},
) {
  const periodo = overrides.periodo ?? "2026-11";
  return {
    id: CUOTA_ID,
    socio_id: overrides.socioId ?? SOCIO_ID,
    periodo,
    importe: overrides.importe ?? "5000.00",
    fecha_vencimiento: `${periodo}-10`,
    fecha_gracia_hasta: `${periodo}-15`,
    estado: overrides.estado ?? "pendiente",
    creada_en: `${periodo}-01T10:00:00.000Z`,
    actualizada_en: `${periodo}-01T10:00:00.000Z`,
  };
}

function cuotaSaldoPendiente() {
  return {
    id: CUOTA_ID,
    periodo: "2026-11",
    importe: "5000.00",
    pagado: "0.00",
    saldo: "5000.00",
    fecha_vencimiento: "2026-11-10",
    fecha_gracia_hasta: "2026-11-15",
    estado: "vencida",
  };
}

function saldosSocioValidos(socioId: string) {
  return {
    socio_id: socioId,
    fecha_referencia: REFERENCIA,
    resumen: {
      total_cuotas: "5000.00",
      total_pagado: "0.00",
      saldo_pendiente: "5000.00",
      cuotas_impagas: 1,
    },
    cuotas: [cuotaSaldoPendiente()],
    pagos: [],
    aplicaciones: [],
  };
}

function getMockTablesPagoDetalle(): Record<string, RespuestaSupabase[]> {
  return {
    socios: [{ data: [SOCIO_ANA], error: null }],
    cuotas: [{ data: [cuotaBasica()], error: null }],
    pagos: [{ data: pagoBasico(), error: null }],
    pago_aplicaciones: [{ data: [], error: null }],
    cuotas_pagos_eventos: [{ data: [], error: null }],
  };
}

function mockPagoDetalleSetup(
  role: string,
  extra?: Record<string, RespuestaSupabase | RespuestaSupabase[]>,
) {
  const tablas: Record<string, RespuestaSupabase[]> = { ...getMockTablesPagoDetalle() };
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      tablas[key] = Array.isArray(value) ? value : [value];
    }
  }

  return mockPaginaAdmin({
    role,
    rpc: (nombre: string, parametros?: Record<string, unknown>) => {
      if (nombre === "consultar_saldos_socio") {
        const socioId =
          typeof parametros?.p_socio_id === "string" ? parametros.p_socio_id : SOCIO_ID;
        return { data: saldosSocioValidos(socioId), error: null };
      }
      return { data: null, error: null };
    },
    tablas,
  });
}

function textoMoneda(valor: string): string {
  return formatearMoneda(valor).replace(/\s+/g, " ");
}

function valorDeDato(etiqueta: string): HTMLElement {
  const termino = screen.getByText(etiqueta, { selector: "dt" });
  const valor = termino.nextElementSibling;
  if (!(valor instanceof HTMLElement)) {
    throw new Error(`No se encontró el valor del dato "${etiqueta}".`);
  }
  return valor;
}

describe("PagoDetallePage", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("muestra heading y claims para el rol admin_general", async () => {
    const { getClaims, rpc, from } = mockPagoDetalleSetup("admin_general");

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();

    // Heading principal dentro de main
    expect(
      within(mainContent).getByRole("heading", {
        level: 1,
        name: `Pago del ${formatearFecha(REFERENCIA)}`,
      }),
    ).toBeInTheDocument();
    expect(within(mainContent).getByText("Activo")).toBeInTheDocument();
    expect(within(mainContent).getByText(`Registrado el ${formatearFechaHora(CREADO_EN)}`)).toBeInTheDocument();

    // Claims y from deben estar configurados
    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
    expect(rpc).toHaveBeenNthCalledWith(2, "consultar_saldos_socio", {
      p_socio_id: SOCIO_ID,
    });
    expect(from).toHaveBeenCalledWith("pagos");
  });

  it("muestra notFound para id no encontrado", async () => {
    const { rpc, from } = mockPagoDetalleSetup("admin_general", {
      pagos: { data: null, error: null },
    });

    await expect(
      PagoDetallePage({ params: Promise.resolve({ id: ID_AUSENTE }) }),
    ).rejects.toThrow("NOT_FOUND");

    expect(notFound).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("pagos");
  });

  it("muestra notFound para UUID inválido", async () => {
    const { rpc, from } = mockPagoDetalleSetup("admin_general");

    await expect(
      PagoDetallePage({ params: Promise.resolve({ id: "invalid-uuid" }) }),
    ).rejects.toThrow("NOT_FOUND");

    expect(notFound).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).not.toHaveBeenCalled();
  });

  it("muestra detalles cuando pago no está anulado", async () => {
    mockPagoDetalleSetup("admin_general");

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();

    // El heading principal corresponde al pago
    expect(
      within(mainContent).getByRole("heading", {
        level: 1,
        name: `Pago del ${formatearFecha(REFERENCIA)}`,
      }),
    ).toBeInTheDocument();
    expect(within(mainContent).getByText("Activo")).toBeInTheDocument();

    expect(
      within(mainContent).getByRole("heading", { level: 2, name: "Resumen del pago" }),
    ).toBeInTheDocument();
    expect(
      within(mainContent).getByRole("heading", { level: 2, name: "Aplicaciones del pago" }),
    ).toBeInTheDocument();
    expect(
      within(mainContent).getByRole("heading", { level: 2, name: "Historial del pago" }),
    ).toBeInTheDocument();
    expect(
      within(mainContent).getByRole("heading", { level: 2, name: "Aplicar saldo disponible" }),
    ).toBeInTheDocument();
    expect(
      within(mainContent).getByRole("heading", { level: 2, name: "Anular pago" }),
    ).toBeInTheDocument();

    const enlaceSocio = within(mainContent).getByRole("link", { name: "Ana Pérez" });
    expect(enlaceSocio).toHaveAttribute("href", `/admin/socios/${SOCIO_ID}`);
    expect(valorDeDato("DNI")).toHaveTextContent("12345678");
    expect(valorDeDato("Fecha de pago")).toHaveTextContent(formatearFecha(REFERENCIA));
    expect(valorDeDato("Importe")).toHaveTextContent(textoMoneda("5000.00"));
    expect(valorDeDato("Importe aplicado")).toHaveTextContent(textoMoneda("0.00"));
    expect(valorDeDato("Saldo disponible")).toHaveTextContent(textoMoneda("5000.00"));
    expect(valorDeDato("Registrado por")).toHaveTextContent("Administrador (admin-1)");
    expect(valorDeDato("Observaciones")).toHaveTextContent("Pago en efectivo");

    expect(within(mainContent).getByText("Este pago no tiene aplicaciones registradas.")).toBeInTheDocument();
    expect(within(mainContent).getByText("Todavía no hay eventos registrados para este pago.")).toBeInTheDocument();

    // Enlaces de acción del encabezado
    expect(within(mainContent).getByRole("link", { name: "Ver historial de pagos" })).toHaveAttribute(
      "href",
      "/admin/socios/pagos",
    );
    expect(within(mainContent).getByRole("link", { name: "Registrar otro pago" })).toHaveAttribute(
      "href",
      `/admin/socios/pagos/nuevo?socioId=${SOCIO_ID}`,
    );

    // Con saldo disponible se muestra el formulario de aplicación y la anulación cerrada
    expect(within(mainContent).getByRole("button", { name: "Aplicar pago a cuotas" })).toBeInTheDocument();
    expect(within(mainContent).getByLabelText("Importe a aplicar a la cuota 11/2026")).toBeInTheDocument();
    expect(within(mainContent).getByRole("button", { name: "Anular pago" })).toBeInTheDocument();
    expect(
      within(mainContent).getByText(
        "La anulación requiere motivo y confirmación explícita. No se elimina físicamente el pago.",
      ),
    ).toBeInTheDocument();
    expect(
      within(mainContent).queryByLabelText("Motivo de anulación (obligatorio)"),
    ).not.toBeInTheDocument();
  });

  it("muestra el detalle con importes numéricos devueltos por PostgREST", async () => {
    mockPagoDetalleSetup("admin_general", {
      pagos: { data: pagoBasico({ importe: 5200 }), error: null },
    });

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();
    expect(
      within(mainContent).getByRole("heading", { level: 1, name: `Pago del ${formatearFecha(REFERENCIA)}` }),
    ).toBeInTheDocument();
    expect(
      within(mainContent).getByRole("heading", { level: 2, name: "Resumen del pago" }),
    ).toBeInTheDocument();
    expect(valorDeDato("Importe")).toHaveTextContent(textoMoneda("5200.00"));
    expect(valorDeDato("Saldo disponible")).toHaveTextContent(textoMoneda("5200.00"));
    expect(mainContent).not.toHaveTextContent(
      "No pudimos cargar el detalle del pago. Intentá nuevamente en unos minutos.",
    );
  });

  it("muestra alerta cuando error al cargar", async () => {
    const { rpc, from } = mockPagoDetalleSetup("admin_general", {
      pagos: { data: null, error: { message: "fallo base" } },
    });

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();
    expect(
      within(mainContent).getByRole("heading", { level: 1, name: "Detalle de pago" }),
    ).toBeInTheDocument();

    const alerta = within(mainContent).getByRole("alert");
    expect(alerta).toHaveTextContent(
      "No pudimos cargar el detalle del pago. Intentá nuevamente en unos minutos.",
    );
    expect(within(mainContent).queryByText("Resumen del pago")).not.toBeInTheDocument();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("pagos");
  });

  it("muestra formulario de anulación", async () => {
    mockPagoDetalleSetup("admin_general");

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();

    expect(within(mainContent).getByRole("button", { name: "Anular pago" })).toBeInTheDocument();
    expect(
      within(mainContent).getByText(
        "La anulación requiere motivo y confirmación explícita. No se elimina físicamente el pago.",
      ),
    ).toBeInTheDocument();
    expect(
      within(mainContent).queryByLabelText("Motivo de anulación (obligatorio)"),
    ).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(within(mainContent).getByRole("button", { name: "Anular pago" }));

    expect(within(mainContent).getByLabelText("Motivo de anulación (obligatorio)")).toBeInTheDocument();
    expect(within(mainContent).getByRole("button", { name: "Confirmar anulación" })).toBeInTheDocument();
    expect(within(mainContent).getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
  });

  it("muestra enlaces de acción cuando hay saldo disponible", async () => {
    mockPagoDetalleSetup("admin_general");

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();

    expect(within(mainContent).getByRole("link", { name: "Ver historial de pagos" })).toHaveAttribute(
      "href",
      "/admin/socios/pagos",
    );
    expect(within(mainContent).getByRole("link", { name: "Registrar otro pago" })).toHaveAttribute(
      "href",
      `/admin/socios/pagos/nuevo?socioId=${SOCIO_ID}`,
    );
    expect(within(mainContent).getByRole("button", { name: "Aplicar pago a cuotas" })).toBeInTheDocument();
    expect(
      within(mainContent).getByLabelText("Importe a aplicar a la cuota 11/2026"),
    ).toBeInTheDocument();
  });

  it("muestra evento de pago anulado con motivo", async () => {
    const { rpc, from } = mockPagoDetalleSetup("admin_general", {
      cuotas_pagos_eventos: {
        data: [
          {
            id: 20,
            socio_id: SOCIO_ID,
            cuota_id: CUOTA_ID,
            pago_id: PAGO_ID,
            aplicacion_id: null,
            tipo_evento: "pago_anulado",
            actor_user_id: "admin-1",
            actor_tipo: "admin",
            motivo: "Motivo de prueba",
            detalle: { importe: "5000.00", fecha_pago: REFERENCIA },
            creado_en: CREADO_EN,
          },
        ],
        error: null,
      },
    });

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    const mainContent = screen.getByRole("main");
    expect(mainContent).toBeInTheDocument();

    const tablaHistorial = within(mainContent).getByRole("table", {
      name: "Historial de auditoría del pago",
    });
    expect(
      within(tablaHistorial).getByText(
        `Pago anulado por ${textoMoneda("5000.00")}.`,
      ),
    ).toBeInTheDocument();
    expect(within(tablaHistorial).getByText("Motivo de prueba")).toBeInTheDocument();
    expect(within(tablaHistorial).getByText("Administrador (admin-1)")).toBeInTheDocument();

    expect(from).toHaveBeenCalledWith("pagos");
    expect(from).toHaveBeenCalledWith("cuotas_pagos_eventos");
    expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
  });
});
