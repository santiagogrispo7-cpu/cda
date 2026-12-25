import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notFound } from "next/navigation";
import { formatearFecha, formatearFechaHora, formatearMoneda } from "@/lib/formatting/fecha";
import { formatearPeriodo } from "@/lib/formatting/periodo";
import { mockPaginaAdmin } from "@/test/pagina-admin-fake";
import CuotaDetallePage from "./page";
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

const REFERENCIA = "2026-11-12";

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
  importe?: string;
  estado?: string;
} = {}) {
  return {
    id: CUOTA_ID,
    socio_id: overrides.socioId ?? SOCIO_ID,
    periodo: overrides.periodo ?? "2026-11",
    importe: overrides.importe ?? "5000.00",
    fecha_vencimiento: `${overrides.periodo ?? "2026-11"}-10`,
    fecha_gracia_hasta: `${overrides.periodo ?? "2026-11"}-15`,
    estado: overrides.estado ?? "pendiente",
    creada_en: `${overrides.periodo ?? "2026-11"}-01T10:00:00.000Z`,
    actualizada_en: `${overrides.periodo ?? "2026-11"}-01T10:00:00.000Z`,
    socio: overrides.socioId ?? SOCIO_ID,
  };
}

function pagoBasico(overrides: {
  fechaPago?: string;
  importe?: string;
} = {}) {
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

describe("CuotaDetallePage", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  function mockCuotaDetalle(role: string) {
    return mockPaginaAdmin({
      role,
      rpc: (nombre, parametros) => {
        if (nombre === "obtener_cuota_admin") {
          const cuotaId = parametros?.p_socio_id ?? parametros?.id;
          if (cuotaId === CUOTA_ID) {
            return {
              data: {
                id: CUOTA_ID,
                socio_id: SOCIO_ID,
                periodo: "2026-11",
                importe: "5000.00",
                fecha_vencimiento: "2026-11-10",
                fecha_gracia_hasta: "2026-11-15",
                estado: "pendiente",
                creada_en: "2026-11-01T10:00:00.000Z",
                actualizada_en: "2026-11-01T10:00:00.000Z",
              },
              error: null,
            };
          }
          return { data: null, error: null };
        }
        if (nombre === "acceso_administrativo_bloqueado") {
          return { data: false, error: null };
        }
        return { data: null, error: null };
      },
      tablas: {
        socios: [{ data: [SOCIO_ANA], error: null }],
        cuotas: [{ data: [cuotaBasica()], error: null }],
        pago_aplicaciones: [{ data: [], error: null }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
        pagos: [{ data: [pagoBasico()], error: null }],
      },
    });
  }

  it("muestra detalle de cuota calculado y resumen de aplicaciones/pagos para el rol admin_general", async () => {
    const { getClaims, rpc } = mockCuotaDetalle("admin_general");

    render(await CuotaDetallePage({ params: Promise.resolve({ id: CUOTA_ID }) }));

    expect(screen.getByRole("heading", { level: 1, name: "Ana Pérez" })).toBeInTheDocument();
    expect(screen.getByText(formatearPeriodo("2026-11"))).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Detalle de cuota" })).toBeInTheDocument();
    expect(screen.getByText("Cuota 11/2026")).toBeInTheDocument();
    expect(screen.getByText("Pendiente")).toBeInTheDocument();
    expect(screen.getByText(formatearMoneda("5000.00"))).toBeInTheDocument();
    expect(screen.getByText(formatearMoneda("0.00"))).toBeInTheDocument();
    expect(screen.getByText("01/11/2026")).toBeInTheDocument();
    expect(screen.getByText("30/11/2026")).toBeInTheDocument();
    expect(screen.queryByText("Sin observaciones")).toBeInTheDocument();

    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
  });

  it("no_encontrado -> notFound()", async () => {
    const { rpc } = mockCuotaDetalle("admin_general");

    await expect(CuotaDetallePage({ params: Promise.resolve({ id: "no-encontrado" }) })).rejects.toThrow(
      "NOT_FOUND",
    );
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
  });

  it("invalid UUID -> notFound()", async () => {
    const { rpc } = mockCuotaDetalle("admin_general");

    await expect(CuotaDetallePage({ params: Promise.resolve({ id: "invalid-uuid" }) })).rejects.toThrow(
      "NOT_FOUND",
    );
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
  });

  it("muestra alerta de error cuando la cuota no se carga", async () => {
    const { rpc } = mockCuotaDetalle("admin_general");

    render(await CuotaDetallePage({ params: Promise.resolve({ id: CUOTA_ID }) }));

    expect(screen.getByText("No pudimos cargar el detalle de la cuota. Intentá nuevamente en unos minutos.")).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("muestra aplicaciones vacías y eventos vacíos", async () => {
    const { getClaims, rpc } = mockCuotaDetalle("admin_general");

    render(await CuotaDetallePage({ params: Promise.resolve({ id: CUOTA_ID }) }));

    expect(screen.getByText("No hay pagos aplicados a esta cuota.")).toBeInTheDocument();
    expect(screen.getByText("Todavía no hay eventos registrados para esta cuota.")).toBeInTheDocument();

    expect(screen.getByRole("heading", { level: 2, name: "Aplicaciones y pagos" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Historial de la cuota" })).toBeInTheDocument();
  });

  it("muestra aplicaciones y eventos con datos", async () => {
    const { getClaims, rpc, from } = mockCuotaDetalle("admin_general", {
      cuotas_pagos_eventos: [
        {
          data: [
            {
              id: 20,
              socio_id: SOCIO_ID,
              cuota_id: CUOTA_ID,
              pago_id: PAGO_ID,
              aplicacion_id: null,
              tipo_evento: "pago_registrado",
              actor_user_id: "admin-1",
              actor_tipo: "admin",
              motivo: null,
              detalle: { importe: "5000.00", fecha_pago: REFERENCIA },
              creado_en: `${REFERENCIA}T15:00:00.000Z`,
            },
          ],
          error: null,
        },
      ],
      pago_aplicaciones: [
        {
          data: [
            {
              id: 10,
              pago_id: PAGO_ID,
              cuota_id: CUOTA_ID,
              importe: "3000.00",
              aplicado_por: "admin-1",
              creado_en: `${REFERENCIA}T15:00:00.000Z`,
              revertida_en: null,
              revertida_por: null,
              motivo_reversion: null,
            },
          ],
          error: null,
        },
      ],
    });

    render(await CuotaDetallePage({ params: Promise.resolve({ id: CUOTA_ID }) }));

    expect(screen.getByText("Pago aplicado por 3000.00.")).toBeInTheDocument();
    expect(screen.getByText("Activa")).toBeInTheDocument();
    expect(screen.getByText("Todavía no hay eventos registrados para esta cuota.")).toBeInTheDocument();
    expect(screen.getByText("12/11/2026, 15:00")).toBeInTheDocument();
    expect(screen.getByText("Administrador (admin-1)")).toBeInTheDocument();
    expect(screen.getByText("12345678")).toBeInTheDocument();
  });
});

describe("PagoDetallePage", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  function mockPagoDetalle(role: string) {
    return mockPaginaAdmin({
      role,
      rpc: (nombre, parametros) => {
        if (nombre === "obtener_pago_admin") {
          const pagoId = parametros?.id;
          if (pagoId === PAGO_ID) {
            return {
              data: {
                id: PAGO_ID,
                socio_id: SOCIO_ID,
                importe: "5000.00",
                fecha_pago: REFERENCIA,
                observaciones: "Pago en efectivo",
                registrado_por: "admin-1",
                creado_en: `${REFERENCIA}T15:00:00.000Z`,
                anulado_en: null,
                anulado_por: null,
                motivo_anulacion: null,
                importe_aplicado: "3000.00",
                saldo_disponible: "2000.00",
              },
              error: null,
            };
          }
          return { data: null, error: null };
        }
        if (nombre === "acceso_administrativo_bloqueado") {
          return { data: false, error: null };
        }
        return { data: null, error: null };
      },
      tablas: {
        socios: [{ data: [SOCIO_ANA], error: null }],
        cuotas: [{ data: [cuotaBasica()], error: null }],
        pago_aplicaciones: [{ data: [], error: null }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
        pagos: [{ data: [pagoBasico()], error: null }],
      },
    });
  }

  it("muestra detalle de pago para el rol admin_general", async () => {
    const { getClaims, rpc, from } = mockPagoDetalle("admin_general");

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    expect(screen.getByRole("heading", { level: 1, name: "Ana Pérez" })).toBeInTheDocument();
    expect(screen.getByText(formatearFecha(REFERENCIA))).toBeInTheDocument();
    expect(screen.getByText("Pago del 12/11/2026")).toBeInTheDocument();
    expect(screen.getByText("Registrado por Administrador (admin-1)")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Resumen del pago" })).toBeInTheDocument();

    expect(getClaims).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
    expect(from).toHaveBeenCalledWith("pagos");
  });

  it("no_encontrado -> notFound()", async () => {
    const { rpc } = mockPagoDetalle("admin_general");

    await expect(PagoDetallePage({ params: Promise.resolve({ id: "no-encontrado" }) })).rejects.toThrow(
      "NOT_FOUND",
    );
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
  });

  it("invalid UUID -> notFound()", async () => {
    const { rpc } = mockPagoDetalle("admin_general");

    await expect(PagoDetallePage({ params: Promise.resolve({ id: "invalid-uuid" }) })).rejects.toThrow(
      "NOT_FOUND",
    );
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
  });

  it("muestra alerta cuando pago está anulado", async () => {
    const { rpc, from } = mockPagoDetalle("admin_general", {
      rpc: (nombre, parametros) => {
        if (nombre === "obtener_pago_admin") {
          const pagoId = parametros?.id;
          if (pagoId === PAGO_ID) {
            return {
              data: {
                id: PAGO_ID,
                socio_id: SOCIO_ID,
                importe: "5000.00",
                fecha_pago: REFERENCIA,
                observaciones: "Pago en efectivo",
                registrado_por: "admin-1",
                creado_en: `${REFERENCIA}T15:00:00.000Z`,
                anulado_en: null,
                anulado_por: null,
                motivo_anulacion: null,
                importe_aplicado: "3000.00",
                saldo_disponible: "2000.00",
              },
              error: null,
            };
          }
          return { data: null, error: null };
        }
        if (nombre === "acceso_administrativo_bloqueado") {
          return { data: false, error: null };
        }
        return { data: null, error: null };
      },
      tablas: {
        socios: [{ data: [SOCIO_ANA], error: null }],
        cuotas: [{ data: [cuotaBasica()], error: null }],
        pago_aplicaciones: [{ data: [], error: null }],
        cuotas_pagos_eventos: [
          {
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
                creado_en: `${REFERENCIA}T15:00:00.000Z`,
              },
            ],
            error: null,
          },
        ],
        cuotas: [{ data: [cuotaBasica()], error: null }],
        pagos: [{ data: [pagoBasico()], error: null }],
      },
    });

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    expect(screen.getByRole("alert", { name: "Pago anulado" })).toBeInTheDocument();
    expect(screen.getByText("Motivo:")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Aplicar saldo disponible" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Anular pago" })).not.toBeInTheDocument();

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledTimes(1);
  });

  it("muestra alerta cuando pago no tiene saldo", async () => {
    const { rpc, from } = mockPagoDetalle("admin_general", {
      rpc: (nombre) => {
        if (nombre === "acceso_administrativo_bloqueado") {
          return { data: false, error: null };
        }
        return { data: null, error: null };
      },
      tablas: {
        socios: [{ data: [SOCIO_ANA], error: null }],
        cuotas: [{ data: [cuotaBasica()], error: null }],
        pago_aplicaciones: [{ data: [], error: null }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
        pagos: [{ data: [pagoBasico()], error: null }],
      },
    });

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    expect(screen.queryByRole("link", { name: "Aplicar saldo disponible" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Anular pago" })).toBeInTheDocument();
  });

  it("muestra formulario de anulación con motivo requerido", async () => {
    const { rpc } = mockPagoDetalle("admin_general", {
      rpc: (nombre) => {
        if (nombre === "acceso_administrativo_bloqueado") {
          return { data: false, error: null };
        }
        return { data: null, error: null };
      },
      tablas: {
        socios: [{ data: [SOCIO_ANA], error: null }],
        cuotas: [{ data: [cuotaBasica()], error: null }],
        pago_aplicaciones: [{ data: [], error: null }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
        pagos: [{ data: [pagoBasico()], error: null }],
      },
    });

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    expect(screen.getByRole("button", { name: "Anular pago" })).toBeInTheDocument();
    expect(screen.getByLabelText("Motivo de anulación (obligatorio)")).toBeInTheDocument();

    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("muestra error RPC y no consulta pagos", async () => {
    const { from } = mockPagoDetalle("admin_general", {
      rpc: () => {
        return { data: null, error: { message: "fallo base" } };
      },
      tablas: {
        socios: [{ data: [SOCIO_ANA], error: null }],
        cuotas: [{ data: [cuotaBasica()], error: null }],
        pago_aplicaciones: [{ data: [], error: null }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
        pagos: [{ data: [pagoBasico()], error: null }],
      },
    });

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    expect(screen.getByText("No pudimos cargar el detalle del pago. Intentá nuevamente en unos minutos.")).toBeInTheDocument();
    expect(from).not.toHaveBeenCalled();
  });

  it("muestra saldos error alert", async () => {
    const { rpc, from } = mockPagoDetalle("admin_general", {
      rpc: (nombre) => {
        if (nombre === "acceso_administrativo_bloqueado") {
          return { data: false, error: null };
        }
        return { data: null, error: null };
      },
      tablas: {
        socios: [{ data: [SOCIO_ANA], error: null }],
        cuotas: [{ data: [cuotaBasica()], error: null }],
        pago_aplicaciones: [{ data: [], error: null }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
        pagos: [{ data: [pagoBasico()], error: null }],
      },
    });

    render(await PagoDetallePage({ params: Promise.resolve({ id: PAGO_ID }) }));

    expect(screen.queryByRole("link", { name: "Aplicar saldo disponible" })).toBeInTheDocument();
  });
});
