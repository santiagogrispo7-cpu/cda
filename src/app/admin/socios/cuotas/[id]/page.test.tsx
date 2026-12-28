import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notFound } from "next/navigation";
import PagoDetallePage from "@/app/admin/socios/pagos/[id]/page";
import { fechaActualClubISO, formatearFecha, formatearFechaHora } from "@/lib/formatting/fecha";
import { formatearMoneda } from "@/lib/formatting/moneda";
import { formatearPeriodo } from "@/lib/formatting/periodo";
import { mockPaginaAdmin, type OpcionesPaginaAdmin } from "@/test/pagina-admin-fake";
import type { RespuestaSupabase } from "@/test/supabase-fake";
import CuotaDetallePage from "./page";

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

function cuotaBasica(overrides: {
  socioId?: string;
  periodo?: string;
  importe?: string | number;
  estado?: string;
} = {}) {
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

type RpcFalso = NonNullable<OpcionesPaginaAdmin["rpc"]>;
type ConfiguracionTablas = Record<string, RespuestaSupabase[]>;

function mockDetalleSetup(
  role: string,
  tablasBase: ConfiguracionTablas,
  overrides: { rpc?: RpcFalso; tablas?: ConfiguracionTablas } = {},
) {
  const tablas: ConfiguracionTablas = { ...tablasBase, ...overrides.tablas };

  return mockPaginaAdmin({
    role,
    rpc: (nombre: string, parametros?: Record<string, unknown>) => {
      if (overrides.rpc) {
        return overrides.rpc(nombre, parametros);
      }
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

function mockCuotaDetalle(
  role: string,
  overrides: { rpc?: RpcFalso; tablas?: ConfiguracionTablas } = {},
) {
  const tablasBase: ConfiguracionTablas = {
    socios: [{ data: SOCIO_ANA, error: null }],
    cuotas: [{ data: cuotaBasica(), error: null }],
    pago_aplicaciones: [{ data: [], error: null }],
    cuotas_pagos_eventos: [{ data: [], error: null }],
    pagos: [{ data: [pagoBasico()], error: null }],
  };
  return mockDetalleSetup(role, tablasBase, overrides);
}

function mockPagoDetalle(
  role: string,
  overrides: { rpc?: RpcFalso; tablas?: ConfiguracionTablas } = {},
) {
  const tablasBase: ConfiguracionTablas = {
    socios: [{ data: [SOCIO_ANA], error: null }],
    cuotas: [{ data: [cuotaBasica()], error: null }],
    pagos: [{ data: pagoBasico(), error: null }],
    pago_aplicaciones: [{ data: [], error: null }],
    cuotas_pagos_eventos: [{ data: [], error: null }],
  };
  return mockDetalleSetup(role, tablasBase, overrides);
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

describe("CuotaDetallePage", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("muestra detalle de cuota calculado y resumen de aplicaciones/pagos para el rol admin_general", async () => {
    const { getClaims, rpc, from } = mockCuotaDetalle("admin_general");

    render(await CuotaDetallePage({ params: Promise.resolve({ id: CUOTA_ID }) }));

    expect(
      screen.getByRole("heading", { level: 1, name: "Cuota 11/2026" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Resumen de la cuota" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Vencida")).toBeInTheDocument();
    expect(
      screen.getByText(
        `Estado según la fecha de referencia del club (${formatearFecha(fechaActualClubISO())})`,
      ),
    ).toBeInTheDocument();

    const enlaceSocio = screen.getByRole("link", { name: "Ana Pérez" });
    expect(enlaceSocio).toHaveAttribute("href", `/admin/socios/${SOCIO_ID}`);
    expect(valorDeDato("DNI")).toHaveTextContent("12345678");
    expect(valorDeDato("Período")).toHaveTextContent(formatearPeriodo("2026-11"));
    expect(valorDeDato("Importe original")).toHaveTextContent(textoMoneda("5000.00"));
    expect(valorDeDato("Total pagado")).toHaveTextContent(textoMoneda("0.00"));
    expect(valorDeDato("Saldo pendiente")).toHaveTextContent(textoMoneda("5000.00"));
    expect(valorDeDato("Vencimiento")).toHaveTextContent("10/11/2026");
    expect(valorDeDato("Plazo de gracia hasta")).toHaveTextContent("15/11/2026");
    expect(valorDeDato("Última actualización")).toHaveTextContent(
      formatearFechaHora("2026-11-01T10:00:00.000Z"),
    );
    expect(screen.queryByText("Sin observaciones")).not.toBeInTheDocument();

    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
    expect(from).toHaveBeenCalledWith("cuotas");
    expect(from).toHaveBeenCalledWith("socios");
    expect(from).toHaveBeenCalledWith("pago_aplicaciones");
    expect(from).toHaveBeenCalledWith("cuotas_pagos_eventos");
    expect(from).not.toHaveBeenCalledWith("pagos");
  });

  it("no_encontrado -> notFound()", async () => {
    const { rpc, from } = mockCuotaDetalle("admin_general", {
      tablas: { cuotas: [{ data: null, error: null }] },
    });

    await expect(
      CuotaDetallePage({ params: Promise.resolve({ id: ID_AUSENTE }) }),
    ).rejects.toThrow("NOT_FOUND");

    expect(notFound).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("cuotas");
  });

  it("invalid UUID -> notFound()", async () => {
    const { rpc, from } = mockCuotaDetalle("admin_general");

    await expect(
      CuotaDetallePage({ params: Promise.resolve({ id: "invalid-uuid" }) }),
    ).rejects.toThrow("NOT_FOUND");

    expect(notFound).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).not.toHaveBeenCalled();
  });

  it("muestra alerta de error cuando la cuota no se carga", async () => {
    const { rpc, from } = mockCuotaDetalle("admin_general", {
      tablas: { cuotas: [{ data: null, error: { code: "PGRST" } }] },
    });

    render(await CuotaDetallePage({ params: Promise.resolve({ id: CUOTA_ID }) }));

    expect(
      screen.getByRole("heading", { level: 1, name: "Detalle de cuota" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "No pudimos cargar el detalle de la cuota. Intentá nuevamente en unos minutos.",
      ),
    ).toBeInTheDocument();
    expect(notFound).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("cuotas");
  });

  it("muestra detalle con importes numéricos devueltos por PostgREST", async () => {
    mockCuotaDetalle("admin_general", {
      tablas: {
        cuotas: [{ data: cuotaBasica({ importe: 5200 }), error: null }],
        pago_aplicaciones: [
          {
            data: [
              {
                id: 10,
                pago_id: PAGO_ID,
                cuota_id: CUOTA_ID,
                importe: 1500.5,
                aplicado_por: "admin-1",
                creado_en: CREADO_EN,
                revertida_en: null,
                revertida_por: null,
                motivo_reversion: null,
              },
            ],
            error: null,
          },
        ],
        pagos: [{ data: [pagoBasico({ importe: 5200 })], error: null }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
      },
    });

    render(await CuotaDetallePage({ params: Promise.resolve({ id: CUOTA_ID }) }));

    expect(valorDeDato("Importe original")).toHaveTextContent(textoMoneda("5200.00"));
    expect(valorDeDato("Total pagado")).toHaveTextContent(textoMoneda("1500.50"));
    expect(valorDeDato("Saldo pendiente")).toHaveTextContent(textoMoneda("3699.50"));

    const tablaAplicaciones = screen.getByRole("table", {
      name: "Aplicaciones de pagos a la cuota",
    });
    expect(within(tablaAplicaciones).getByText(textoMoneda("1500.50"))).toBeInTheDocument();
    expect(within(tablaAplicaciones).getByRole("link", { name: /Pago del/ })).toHaveTextContent(
      textoMoneda("5200.00"),
    );
    expect(screen.queryByText("No pudimos cargar el detalle de la cuota.")).not.toBeInTheDocument();
  });

  it("muestra aplicaciones vacías y eventos vacíos", async () => {
    mockCuotaDetalle("admin_general");

    render(await CuotaDetallePage({ params: Promise.resolve({ id: CUOTA_ID }) }));

    expect(
      screen.getByRole("heading", { level: 2, name: "Aplicaciones y pagos" }),
    ).toBeInTheDocument();
    expect(screen.getByText("No hay pagos aplicados a esta cuota.")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Historial de la cuota" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Todavía no hay eventos registrados para esta cuota."),
    ).toBeInTheDocument();
  });

  it("muestra aplicaciones y eventos con datos", async () => {
    const { getClaims, rpc, from } = mockCuotaDetalle("admin_general", {
      tablas: {
        pago_aplicaciones: [
          {
            data: [
              {
                id: 10,
                pago_id: PAGO_ID,
                cuota_id: CUOTA_ID,
                importe: "3000.00",
                aplicado_por: "admin-1",
                creado_en: CREADO_EN,
                revertida_en: null,
                revertida_por: null,
                motivo_reversion: null,
              },
            ],
            error: null,
          },
        ],
        cuotas_pagos_eventos: [
          {
            data: [
              {
                id: 20,
                socio_id: SOCIO_ID,
                cuota_id: CUOTA_ID,
                pago_id: PAGO_ID,
                aplicacion_id: 10,
                tipo_evento: "pago_registrado",
                actor_user_id: "admin-1",
                actor_tipo: "admin",
                motivo: null,
                detalle: { importe: "5000.00", fecha_pago: REFERENCIA },
                creado_en: CREADO_EN,
              },
            ],
            error: null,
          },
        ],
      },
    });

    render(await CuotaDetallePage({ params: Promise.resolve({ id: CUOTA_ID }) }));

    expect(screen.getByText("Vencida")).toBeInTheDocument();
    expect(valorDeDato("Total pagado")).toHaveTextContent(textoMoneda("3000.00"));
    expect(valorDeDato("Saldo pendiente")).toHaveTextContent(textoMoneda("2000.00"));

    const tablaAplicaciones = screen.getByRole("table", {
      name: "Aplicaciones de pagos a la cuota",
    });
    expect(within(tablaAplicaciones).getByText("Activa")).toBeInTheDocument();
    expect(within(tablaAplicaciones).getByText(formatearFechaHora(CREADO_EN))).toBeInTheDocument();
    const enlacePago = within(tablaAplicaciones).getByRole("link", {
      name: /Pago del 12\/11\/2026/,
    });
    expect(enlacePago).toHaveAttribute("href", `/admin/socios/pagos/${PAGO_ID}`);
    expect(enlacePago).toHaveTextContent("Pago del 12/11/2026");
    expect(enlacePago).toHaveTextContent(textoMoneda("5000.00"));
    expect(within(tablaAplicaciones).getByText(textoMoneda("3000.00"))).toBeInTheDocument();
    expect(
      within(tablaAplicaciones).getByText("Administrador (admin-1)"),
    ).toBeInTheDocument();

    const tablaEventos = screen.getByRole("table", {
      name: "Historial de auditoría de la cuota",
    });
    expect(
      within(tablaEventos).getByText(
        `Pago registrado por ${textoMoneda("5000.00")} con fecha ${formatearFecha(REFERENCIA)}.`,
      ),
    ).toBeInTheDocument();
    expect(within(tablaEventos).getByText("Administrador (admin-1)")).toBeInTheDocument();
    expect(within(tablaEventos).getByText(formatearFechaHora(CREADO_EN))).toBeInTheDocument();
    expect(
      screen.queryByText("Todavía no hay eventos registrados para esta cuota."),
    ).not.toBeInTheDocument();

    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
    expect(from).toHaveBeenCalledWith("pagos");
  });
});

describe("PagoDetallePage", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("muestra detalle de pago para el rol admin_general", async () => {
    const { getClaims, rpc, from } = mockPagoDetalle("admin_general");

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: `Pago del ${formatearFecha(REFERENCIA)}`,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Activo")).toBeInTheDocument();
    expect(screen.getByText(`Registrado el ${formatearFechaHora(CREADO_EN)}`)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Resumen del pago" }),
    ).toBeInTheDocument();

    const enlaceSocio = screen.getByRole("link", { name: "Ana Pérez" });
    expect(enlaceSocio).toHaveAttribute("href", `/admin/socios/${SOCIO_ID}`);
    expect(valorDeDato("DNI")).toHaveTextContent("12345678");
    expect(valorDeDato("Fecha de pago")).toHaveTextContent(formatearFecha(REFERENCIA));
    expect(valorDeDato("Importe")).toHaveTextContent(textoMoneda("5000.00"));
    expect(valorDeDato("Importe aplicado")).toHaveTextContent(textoMoneda("0.00"));
    expect(valorDeDato("Saldo disponible")).toHaveTextContent(textoMoneda("5000.00"));
    expect(valorDeDato("Registrado por")).toHaveTextContent("Administrador (admin-1)");
    expect(valorDeDato("Observaciones")).toHaveTextContent("Pago en efectivo");

    expect(screen.getByText("Este pago no tiene aplicaciones registradas.")).toBeInTheDocument();
    expect(
      screen.getByText("Todavía no hay eventos registrados para este pago."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Aplicar saldo disponible" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Anular pago" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ver historial de pagos" }),
    ).toHaveAttribute("href", "/admin/socios/pagos");
    expect(screen.getByRole("link", { name: "Registrar otro pago" })).toHaveAttribute(
      "href",
      `/admin/socios/pagos/nuevo?socioId=${SOCIO_ID}`,
    );
    expect(screen.getByRole("button", { name: "Aplicar pago a cuotas" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anular pago" })).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Motivo de anulación (obligatorio)"),
    ).not.toBeInTheDocument();

    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
    expect(rpc).toHaveBeenNthCalledWith(2, "consultar_saldos_socio", {
      p_socio_id: SOCIO_ID,
    });
    expect(from).toHaveBeenCalledWith("pagos");
    expect(from).toHaveBeenCalledWith("socios");
    expect(from).toHaveBeenCalledWith("pago_aplicaciones");
    expect(from).toHaveBeenCalledWith("cuotas_pagos_eventos");
  });

  it("no_encontrado -> notFound()", async () => {
    const { rpc, from } = mockPagoDetalle("admin_general", {
      tablas: { pagos: [{ data: null, error: null }] },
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

  it("invalid UUID -> notFound()", async () => {
    const { rpc, from } = mockPagoDetalle("admin_general");

    await expect(
      PagoDetallePage({ params: Promise.resolve({ id: "invalid-uuid" }) }),
    ).rejects.toThrow("NOT_FOUND");

    expect(notFound).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).not.toHaveBeenCalled();
  });

  it("muestra alerta cuando pago está anulado", async () => {
    const { rpc, from } = mockPagoDetalle("admin_general", {
      tablas: {
        pagos: [
          {
            data: {
              ...pagoBasico(),
              anulado_en: "2026-11-13T16:00:00.000Z",
              anulado_por: "admin-2",
              motivo_anulacion: "Motivo de prueba",
            },
            error: null,
          },
        ],
      },
    });

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: `Pago del ${formatearFecha(REFERENCIA)}`,
      }),
    ).toBeInTheDocument();
    const alerta = screen.getByRole("alert");
    expect(within(alerta).getByText("Pago anulado")).toBeInTheDocument();
    expect(alerta).toHaveTextContent(
      `Anulado el ${formatearFechaHora("2026-11-13T16:00:00.000Z")} por Administrador (admin-2).`,
    );
    expect(alerta).toHaveTextContent("Motivo: Motivo de prueba");

    expect(screen.getByText("Anulado")).toBeInTheDocument();
    expect(valorDeDato("Anulado por")).toHaveTextContent("Administrador (admin-2)");
    expect(
      screen.queryByText("Aplicar saldo disponible", { selector: "h2" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Anular pago", { selector: "h2" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aplicar pago a cuotas" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Anular pago" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Registrar otro pago" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver historial de pagos" })).toBeInTheDocument();

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).toHaveBeenCalledTimes(4);
    expect(from).toHaveBeenCalledWith("pagos");
    expect(from).toHaveBeenCalledWith("socios");
    expect(from).toHaveBeenCalledWith("pago_aplicaciones");
    expect(from).toHaveBeenCalledWith("cuotas_pagos_eventos");
    expect(from).not.toHaveBeenCalledWith("cuotas");
  });

  it("muestra mensaje cuando el pago está aplicado en su totalidad", async () => {
    const { rpc, from } = mockPagoDetalle("admin_general", {
      tablas: {
        pago_aplicaciones: [
          {
            data: [
              {
                id: 10,
                pago_id: PAGO_ID,
                cuota_id: CUOTA_ID,
                importe: "5000.00",
                aplicado_por: "admin-1",
                creado_en: CREADO_EN,
                revertida_en: null,
                revertida_por: null,
                motivo_reversion: null,
              },
            ],
            error: null,
          },
        ],
      },
    });

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    expect(valorDeDato("Importe aplicado")).toHaveTextContent(textoMoneda("5000.00"));
    expect(valorDeDato("Saldo disponible")).toHaveTextContent(textoMoneda("0.00"));
    expect(
      screen.getByText(
        "El pago está aplicado en su totalidad. No queda saldo disponible para aplicar.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Anular pago" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aplicar pago a cuotas" })).not.toBeInTheDocument();

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).toHaveBeenCalledWith("cuotas");
  });

  it("muestra formulario de anulación luego de abrirlo", async () => {
    const { rpc } = mockPagoDetalle("admin_general");

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    expect(screen.getByRole("button", { name: "Anular pago" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "La anulación requiere motivo y confirmación explícita. No se elimina físicamente el pago.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Motivo de anulación (obligatorio)"),
    ).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Anular pago" }));

    expect(screen.getByLabelText("Motivo de anulación (obligatorio)")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Confirmo que quiero anular este pago y revertir sus aplicaciones a cuotas.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar anulación" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("muestra error al cargar el pago y no consulta otras tablas", async () => {
    const { rpc, from } = mockPagoDetalle("admin_general", {
      tablas: { pagos: [{ data: null, error: { message: "fallo base" } }] },
    });

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    expect(
      screen.getByRole("heading", { level: 1, name: "Detalle de pago" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "No pudimos cargar el detalle del pago. Intentá nuevamente en unos minutos.",
      ),
    ).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("pagos");
  });

  it("muestra error al consultar saldos del socio", async () => {
    const { rpc, from } = mockPagoDetalle("admin_general", {
      rpc: (nombre) => {
        if (nombre === "consultar_saldos_socio") {
          return { data: null, error: { message: "fallo saldos" } };
        }
        return { data: null, error: null };
      },
    });

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    expect(
      screen.getByText(
        "No pudimos consultar las cuotas pendientes del socio. Intentá nuevamente en unos minutos.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Aplicar saldo disponible" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aplicar pago a cuotas" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anular pago" })).toBeInTheDocument();

    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
    expect(rpc).toHaveBeenNthCalledWith(2, "consultar_saldos_socio", {
      p_socio_id: SOCIO_ID,
    });
    expect(from).toHaveBeenCalledWith("pagos");
  });
});
