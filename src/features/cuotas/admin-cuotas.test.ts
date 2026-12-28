import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearClienteFalso } from "@/test/supabase-fake";
import type { EventoCuotasPagos } from "@/types/cuotas";
import {
  COLUMNAS_CUOTA_ADMIN,
  construirUrlCuotas,
  descripcionEventoCuotasPagos,
  etiquetaEstadoCuota,
  interpretarFiltrosCuotas,
  listarCuotasAdmin,
  obtenerConfiguracionCuotaAdmin,
  obtenerCuotaAdmin,
  responsableAdministrativo,
  type FiltrosCuotas,
} from "./admin-cuotas";

const SOCIO_ID = "11111111-1111-4111-8111-111111111111";
const CUOTA_ID = "33333333-3333-4333-8333-333333333333";
const PAGO_ID = "44444444-4444-4444-8444-444444444444";

const SOCIO = {
  id: SOCIO_ID,
  nombre: "Ana",
  apellido: "Pérez",
  dni: "12345678",
  estado: "aprobada",
  membresia_estado: "activa",
};

const CUOTA_FILA = {
  id: CUOTA_ID,
  socio_id: SOCIO_ID,
  periodo: "2026-11",
  importe: "5000.00",
  fecha_vencimiento: "2026-11-10",
  fecha_gracia_hasta: "2026-11-15",
  estado: "pendiente",
  creada_en: "2026-11-01T10:00:00.000Z",
  actualizada_en: "2026-11-01T10:00:00.000Z",
};

const APLICACION = {
  id: 10,
  pago_id: PAGO_ID,
  cuota_id: CUOTA_ID,
  importe: "1000.00",
  aplicado_por: "admin-1",
  creado_en: "2026-11-12T12:00:00.000Z",
  revertida_en: null,
  revertida_por: null,
  motivo_reversion: null,
};

const ADMIN_ID = "55555555-5555-4555-8555-555555555555";

const EVENTO: EventoCuotasPagos = {
  id: 20,
  socio_id: SOCIO_ID,
  cuota_id: CUOTA_ID,
  pago_id: null,
  aplicacion_id: null,
  tipo_evento: "cuota_generada",
  actor_user_id: "admin-1",
  actor_tipo: "admin",
  motivo: null,
  detalle: { periodo: "2026-11", importe: "5000.00" },
  creado_en: "2026-11-01T10:00:00.000Z",
};

function filtrosVacios(overrides: Partial<FiltrosCuotas> = {}): FiltrosCuotas {
  return {
    periodo: null,
    estado: null,
    socioId: null,
    busqueda: "",
    pagina: 1,
    ...overrides,
  };
}

describe("admin-cuotas: filtros, URLs y etiquetas", () => {
  it("interpreta filtros válidos y toma el primer valor de arreglos", () => {
    const filtros = interpretarFiltrosCuotas({
      q: ["  Ana  ", "otro"],
      periodo: "2026-11",
      estado: "pagada",
      socioId: SOCIO_ID,
      pagina: "3",
    });

    expect(filtros).toEqual({
      busqueda: "Ana",
      periodo: "2026-11",
      estado: "pagada",
      socioId: SOCIO_ID,
      pagina: 3,
    });
  });

  it("descarta filtros inválidos y normaliza el texto de búsqueda", () => {
    expect(interpretarFiltrosCuotas()).toEqual(filtrosVacios());

    expect(
      interpretarFiltrosCuotas({
        q: " 12.345.678 ",
        periodo: "2026-13",
        estado: "desconocido",
        socioId: "no-es-uuid",
        pagina: "abc",
      }),
    ).toEqual({
      busqueda: "12345678",
      periodo: null,
      estado: null,
      socioId: null,
      pagina: 1,
    });
  });

  it("construye URLs de cuotas conservando filtros y omitiendo la página 1", () => {
    expect(construirUrlCuotas(filtrosVacios())).toBe("/admin/socios/cuotas");

    const filtros = filtrosVacios({
      busqueda: "Ana",
      periodo: "2026-11",
      estado: "vencida",
      socioId: SOCIO_ID,
      pagina: 1,
    });

    expect(construirUrlCuotas(filtros)).toBe(
      `/admin/socios/cuotas?q=Ana&periodo=2026-11&estado=vencida&socioId=${SOCIO_ID}`,
    );
    expect(construirUrlCuotas(filtros, 2)).toBe(
      `/admin/socios/cuotas?q=Ana&periodo=2026-11&estado=vencida&socioId=${SOCIO_ID}&pagina=2`,
    );
  });

  it("expone etiquetas de estado y responsables administrativos", () => {
    expect(etiquetaEstadoCuota("pendiente")).toBe("Pendiente");
    expect(etiquetaEstadoCuota("pagada")).toBe("Paga");
    expect(etiquetaEstadoCuota("vencida")).toBe("Vencida");

    expect(responsableAdministrativo("sistema", null)).toBe("Sistema");
    expect(responsableAdministrativo("admin", "abc")).toBe("Administrador (abc)");
    expect(responsableAdministrativo("admin", null)).toBe("Administrador");
  });

  it("describe todos los eventos de auditoría de cuotas y pagos", () => {
    const base: EventoCuotasPagos = EVENTO;
    const descripcion = (tipo_evento: EventoCuotasPagos["tipo_evento"], detalle: Record<string, unknown>) =>
      descripcionEventoCuotasPagos({ ...base, tipo_evento, detalle });

    expect(
      descripcion("configuracion_importe_actualizada", {
        importe_anterior: "4000.00",
        importe_nuevo: "5200.00",
      }),
    ).toContain("Importe mensual actualizado");
    expect(descripcion("configuracion_importe_actualizada", { importe_nuevo: "5200.00" })).toContain(
      "5.200",
    );
    expect(descripcion("cuota_generada", { periodo: "2026-11", importe: "5000.00" })).toContain(
      "11/2026",
    );
    expect(descripcion("cuota_vencida", { periodo: "2026-10" })).toBe(
      "Cuota de 10/2026 marcada como vencida.",
    );
    expect(
      descripcion("pago_registrado", { importe: "5000.00", fecha_pago: "2026-11-12" }),
    ).toContain("12/11/2026");
    expect(
      descripcion("pago_aplicado", {
        importe_aplicado: "2500.00",
        cuota_estado_nuevo: "pendiente",
      }),
    ).toContain("pendiente");
    expect(descripcion("pago_aplicado", { importe_aplicado: "2500.00" })).not.toContain("La cuota");
    expect(descripcion("pago_anulado", { importe: "5000.00" })).toContain("Pago anulado");
    expect(descripcion("aplicacion_revertida", { importe_revertido: "1000.00" })).toContain(
      "Aplicación revertida",
    );
  });
});

describe("listarCuotasAdmin", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("lista cuotas con pagado, saldo y estado derivados de las aplicaciones activas", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        cuotas: [
          {
            data: [CUOTA_FILA],
            error: null,
            count: 1,
          },
        ],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [
          {
            data: [
              { cuota_id: CUOTA_ID, importe: "1000.00" },
              { cuota_id: CUOTA_ID, importe: "500.25" },
            ],
            error: null,
          },
        ],
      },
    });

    const resultado = await listarCuotasAdmin(
      cliente.supabase,
      filtrosVacios({ periodo: "2026-11", estado: "vencida", socioId: SOCIO_ID, pagina: 2 }),
      "2026-12-25",
    );

    expect(resultado).toEqual({
      ok: true,
      total: 1,
      totalPaginas: 1,
      cuotas: [
        {
          id: CUOTA_ID,
          socioId: SOCIO_ID,
          periodo: "2026-11",
          importe: "5000.00",
          pagado: "1500.25",
          saldo: "3499.75",
          fechaVencimiento: "2026-11-10",
          fechaGraciaHasta: "2026-11-15",
          estado: "vencida",
          creadaEn: CUOTA_FILA.creada_en,
          actualizadaEn: CUOTA_FILA.actualizada_en,
          socio: SOCIO,
        },
      ],
    });

    const consultaCuotas = cliente.consultas.cuotas?.[0];
    expect(consultaCuotas?.select).toHaveBeenCalledWith(COLUMNAS_CUOTA_ADMIN, { count: "exact" });
    expect(consultaCuotas?.eq).toHaveBeenCalledWith("periodo", "2026-11");
    expect(consultaCuotas?.eq).toHaveBeenCalledWith("estado", "vencida");
    expect(consultaCuotas?.eq).toHaveBeenCalledWith("socio_id", SOCIO_ID);
    expect(consultaCuotas?.range).toHaveBeenCalledWith(20, 39);

    const consultaAplicaciones = cliente.consultas.pago_aplicaciones?.[0];
    expect(consultaAplicaciones?.is).toHaveBeenCalledWith("revertida_en", null);
  });

  it("normaliza importes numéricos de PostgREST en cuotas y aplicaciones", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        cuotas: [
          {
            data: [
              {
                ...CUOTA_FILA,
                periodo: "2026-12",
                                importe: 25000,
                fecha_vencimiento: "2026-12-10",
                fecha_gracia_hasta: "2026-12-15",
                estado: "vencida",
              },
            ],
            error: null,
            count: 1,
          },
        ],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [
          {
            data: [{ cuota_id: CUOTA_ID, importe: 1500.5 }],
            error: null,
          },
        ],
      },
    });

    const resultado = await listarCuotasAdmin(cliente.supabase, filtrosVacios(), "2026-12-12");

    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;
    expect(resultado.cuotas[0]?.importe).toBe("25000.00");
    expect(resultado.cuotas[0]?.pagado).toBe("1500.50");
    expect(resultado.cuotas[0]?.saldo).toBe("23499.50");
    expect(resultado.cuotas[0]?.estado).toBe("pendiente");
  });

  it("rechaza importes numéricos inválidos devueltos por PostgREST", async () => {
    const cuotaConDecimalesInvalidos = crearClienteFalso({
      tablas: {
        cuotas: [
          {
            data: [{ ...CUOTA_FILA, importe: 5000.125 }],
            error: null,
            count: 1,
          },
        ],
      },
    });
    expect(
      await listarCuotasAdmin(cuotaConDecimalesInvalidos.supabase, filtrosVacios()),
    ).toEqual({ ok: false });

    const cuotaNegativa = crearClienteFalso({
      tablas: {
        cuotas: [
          {
            data: [{ ...CUOTA_FILA, importe: -5000 }],
            error: null,
            count: 1,
          },
        ],
      },
    });
    expect(await listarCuotasAdmin(cuotaNegativa.supabase, filtrosVacios())).toEqual({
      ok: false,
    });

    const aplicacionConDecimalesInvalidos = crearClienteFalso({
      tablas: {
        cuotas: [{ data: [CUOTA_FILA], error: null, count: 1 }],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [
          {
            data: [{ cuota_id: CUOTA_ID, importe: 1000.555 }],
            error: null,
          },
        ],
      },
    });
    expect(
      await listarCuotasAdmin(aplicacionConDecimalesInvalidos.supabase, filtrosVacios()),
    ).toEqual({ ok: false });
  });

  it("calcula el estado vencida o pendiente cuando no hay pagos según la fecha de referencia", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        cuotas: [
          {
            data: [
              CUOTA_FILA,
              {
                ...CUOTA_FILA,
                id: "55555555-5555-4555-8555-555555555555",
                periodo: "2026-12",
                fecha_vencimiento: "2026-12-10",
                fecha_gracia_hasta: "2026-12-15",
              },
            ],
            error: null,
            count: 2,
          },
        ],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [{ data: [], error: null }],
      },
    });

    const resultado = await listarCuotasAdmin(cliente.supabase, filtrosVacios(), "2026-12-12");

    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.cuotas.map((cuota) => cuota.estado)).toEqual(["vencida", "pendiente"]);
      expect(resultado.cuotas[0]?.pagado).toBe("0.00");
      expect(resultado.cuotas[0]?.saldo).toBe("5000.00");
    }
  });

  it("filtra por socios encontrados al buscar por texto", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        socios: [
          { data: [{ id: SOCIO_ID }], error: null },
          { data: [SOCIO], error: null },
        ],
        cuotas: [{ data: [CUOTA_FILA], error: null, count: 1 }],
        pago_aplicaciones: [{ data: [], error: null }],
      },
    });

    const resultado = await listarCuotasAdmin(
      cliente.supabase,
      filtrosVacios({ busqueda: "Ana" }),
      "2026-12-25",
    );

    expect(resultado.ok).toBe(true);
    expect(cliente.consultas.cuotas?.[0]?.in).toHaveBeenCalledWith("socio_id", [SOCIO_ID]);
  });

  it("devuelve un listado vacío sin consultar cuotas si la búsqueda no encuentra socios", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        socios: [{ data: [], error: null }],
      },
    });

    const resultado = await listarCuotasAdmin(
      cliente.supabase,
      filtrosVacios({ busqueda: "Inexistente" }),
      "2026-12-25",
    );

    expect(resultado).toEqual({ ok: true, cuotas: [], total: 0, totalPaginas: 0 });
    expect(cliente.from).toHaveBeenCalledTimes(1);
  });

  it("devuelve listado vacío con total de páginas cuando no hay filas", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        cuotas: [{ data: [], error: null, count: 0 }],
      },
    });

    expect(await listarCuotasAdmin(cliente.supabase, filtrosVacios(), "2026-12-25")).toEqual({
      ok: true,
      cuotas: [],
      total: 0,
      totalPaginas: 0,
    });
  });

  it("propaga errores de consulta, de socios, de aplicaciones y filas inválidas", async () => {
    const errorCuotas = crearClienteFalso({
      tablas: { cuotas: [{ data: null, error: { code: "PGRST" } }] },
    });
    expect(await listarCuotasAdmin(errorCuotas.supabase, filtrosVacios())).toEqual({ ok: false });

    const busquedaError = crearClienteFalso({
      tablas: { socios: [{ data: null, error: { code: "PGRST" } }] },
    });
    expect(
      await listarCuotasAdmin(busquedaError.supabase, filtrosVacios({ busqueda: "Ana" })),
    ).toEqual({ ok: false });

    const sociosError = crearClienteFalso({
      tablas: {
        cuotas: [{ data: [CUOTA_FILA], error: null, count: 1 }],
        socios: [{ data: null, error: { code: "PGRST" } }],
      },
    });
    expect(await listarCuotasAdmin(sociosError.supabase, filtrosVacios())).toEqual({ ok: false });

    const aplicacionesError = crearClienteFalso({
      tablas: {
        cuotas: [{ data: [CUOTA_FILA], error: null, count: 1 }],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [{ data: null, error: { code: "PGRST" } }],
      },
    });
    expect(await listarCuotasAdmin(aplicacionesError.supabase, filtrosVacios())).toEqual({
      ok: false,
    });

    const aplicacionInvalida = crearClienteFalso({
      tablas: {
        cuotas: [{ data: [CUOTA_FILA], error: null, count: 1 }],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [{ data: [{ cuota_id: CUOTA_ID, importe: "mal" }], error: null }],
      },
    });
    expect(await listarCuotasAdmin(aplicacionInvalida.supabase, filtrosVacios())).toEqual({
      ok: false,
    });

    const filaInvalida = crearClienteFalso({
      tablas: {
        cuotas: [{ data: [{ ...CUOTA_FILA, periodo: "2026-99" }], error: null, count: 1 }],
      },
    });
    expect(await listarCuotasAdmin(filaInvalida.supabase, filtrosVacios())).toEqual({ ok: false });

    const socioAusente = crearClienteFalso({
      tablas: {
        cuotas: [{ data: [CUOTA_FILA], error: null, count: 1 }],
        socios: [{ data: [], error: null }],
        pago_aplicaciones: [{ data: [], error: null }],
      },
    });
    expect(await listarCuotasAdmin(socioAusente.supabase, filtrosVacios())).toEqual({ ok: false });

    expect(consoleErrorSpy).toHaveBeenCalled();
  });
});

describe("obtenerCuotaAdmin", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("devuelve el detalle con aplicaciones activas/revertidas, pagos y eventos", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        cuotas: [{ data: CUOTA_FILA, error: null }],
        socios: [{ data: SOCIO, error: null }],
        pago_aplicaciones: [
          {
            data: [
              APLICACION,
              {
                ...APLICACION,
                id: 11,
                importe: "2000.00",
                revertida_en: "2026-12-01T10:00:00.000Z",
                revertida_por: "admin-2",
                motivo_reversion: "Error de carga",
              },
            ],
            error: null,
          },
        ],
        cuotas_pagos_eventos: [{ data: [EVENTO], error: null }],
        pagos: [
          {
            data: [
              {
                id: PAGO_ID,
                importe: "5000.00",
                fecha_pago: "2026-11-12",
                anulado_en: null,
              },
            ],
            error: null,
          },
        ],
      },
    });

    const resultado = await obtenerCuotaAdmin(cliente.supabase, CUOTA_ID, "2026-12-25");

    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;

    expect(resultado.detalle.cuota.pagado).toBe("1000.00");
    expect(resultado.detalle.cuota.saldo).toBe("4000.00");
    expect(resultado.detalle.cuota.estado).toBe("vencida");
    expect(resultado.detalle.socio).toEqual(SOCIO);
    expect(resultado.detalle.aplicaciones).toEqual([
      { ...APLICACION, estado: "activa", pago: { id: PAGO_ID, importe: "5000.00", fechaPago: "2026-11-12", estado: "activo" } },
      {
        ...APLICACION,
        id: 11,
        importe: "2000.00",
        revertida_en: "2026-12-01T10:00:00.000Z",
        revertida_por: "admin-2",
        motivo_reversion: "Error de carga",
        estado: "revertida",
        pago: { id: PAGO_ID, importe: "5000.00", fechaPago: "2026-11-12", estado: "activo" },
      },
    ]);
    expect(resultado.detalle.eventos).toEqual([EVENTO]);

    expect(cliente.consultas.cuotas?.[0]?.eq).toHaveBeenCalledWith("id", CUOTA_ID);
  });

  it("normaliza importes numéricos de PostgREST en cuota, aplicaciones y pagos", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        cuotas: [{ data: { ...CUOTA_FILA, importe: 5000 }, error: null }],
        socios: [{ data: SOCIO, error: null }],
        pago_aplicaciones: [
          {
            data: [{ ...APLICACION, importe: 1500.5 }],
            error: null,
          },
        ],
        cuotas_pagos_eventos: [{ data: [], error: null }],
        pagos: [
          {
            data: [
              {
                id: PAGO_ID,
                importe: 5200,
                fecha_pago: "2026-11-12",
                anulado_en: null,
              },
            ],
            error: null,
          },
        ],
      },
    });

    const resultado = await obtenerCuotaAdmin(cliente.supabase, CUOTA_ID, "2026-12-25");

    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;
    expect(resultado.detalle.cuota.importe).toBe("5000.00");
    expect(resultado.detalle.cuota.pagado).toBe("1500.50");
    expect(resultado.detalle.cuota.saldo).toBe("3499.50");
    expect(resultado.detalle.cuota.estado).toBe("vencida");
    expect(resultado.detalle.aplicaciones[0]?.importe).toBe("1500.50");
    expect(resultado.detalle.aplicaciones[0]?.pago?.importe).toBe("5200.00");
  });

  it("rechaza importes numéricos inválidos devueltos por PostgREST", async () => {
    const cuotaConDecimalesInvalidos = crearClienteFalso({
      tablas: {
        cuotas: [{ data: { ...CUOTA_FILA, importe: 5000.125 }, error: null }],
      },
    });
    expect(await obtenerCuotaAdmin(cuotaConDecimalesInvalidos.supabase, CUOTA_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const cuotaNegativa = crearClienteFalso({
      tablas: {
        cuotas: [{ data: { ...CUOTA_FILA, importe: -5000 }, error: null }],
      },
    });
    expect(await obtenerCuotaAdmin(cuotaNegativa.supabase, CUOTA_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const aplicacionConDecimalesInvalidos = crearClienteFalso({
      tablas: {
        cuotas: [{ data: CUOTA_FILA, error: null }],
        socios: [{ data: SOCIO, error: null }],
        pago_aplicaciones: [
          { data: [{ ...APLICACION, importe: 1500.555 }], error: null },
        ],
        cuotas_pagos_eventos: [{ data: [], error: null }],
      },
    });
    expect(
      await obtenerCuotaAdmin(aplicacionConDecimalesInvalidos.supabase, CUOTA_ID),
    ).toEqual({
      ok: false,
      motivo: "error",
    });

    const pagoConDecimalesInvalidos = crearClienteFalso({
      tablas: {
        cuotas: [{ data: CUOTA_FILA, error: null }],
        socios: [{ data: SOCIO, error: null }],
        pago_aplicaciones: [{ data: [APLICACION], error: null }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
        pagos: [
          {
            data: [
              {
                id: PAGO_ID,
                importe: 5200.125,
                fecha_pago: "2026-11-12",
                anulado_en: null,
              },
            ],
            error: null,
          },
        ],
      },
    });
    expect(
      await obtenerCuotaAdmin(pagoConDecimalesInvalidos.supabase, CUOTA_ID),
    ).toEqual({
      ok: false,
      motivo: "error",
    });
  });

  it("marca el pago como anulado y soporta aplicaciones sin pago asociado", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        cuotas: [{ data: CUOTA_FILA, error: null }],
        socios: [{ data: SOCIO, error: null }],
        pago_aplicaciones: [{ data: [APLICACION], error: null }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
        pagos: [
          {
            data: [
              {
                id: PAGO_ID,
                importe: "5000.00",
                fecha_pago: "2026-11-12",
                anulado_en: "2026-12-01T10:00:00.000Z",
              },
            ],
            error: null,
          },
        ],
      },
    });

    const resultado = await obtenerCuotaAdmin(cliente.supabase, CUOTA_ID, "2026-12-25");
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.detalle.aplicaciones[0]?.pago?.estado).toBe("anulado");
    }

    const sinPago = crearClienteFalso({
      tablas: {
        cuotas: [{ data: CUOTA_FILA, error: null }],
        socios: [{ data: SOCIO, error: null }],
        pago_aplicaciones: [{ data: [APLICACION], error: null }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
        pagos: [{ data: [], error: null }],
      },
    });
    const resultadoSinPago = await obtenerCuotaAdmin(sinPago.supabase, CUOTA_ID, "2026-12-25");
    expect(resultadoSinPago.ok).toBe(true);
    if (resultadoSinPago.ok) {
      expect(resultadoSinPago.detalle.aplicaciones[0]?.pago).toBeNull();
    }
  });

  it("devuelve no_encontrado ante fila inexistente", async () => {
    const cliente = crearClienteFalso({
      tablas: { cuotas: [{ data: null, error: null }] },
    });

    expect(await obtenerCuotaAdmin(cliente.supabase, CUOTA_ID)).toEqual({
      ok: false,
      motivo: "no_encontrado",
    });
  });

  it("devuelve error ante fallos de consulta, formato inválido o socio ausente", async () => {
    const errorCuota = crearClienteFalso({
      tablas: { cuotas: [{ data: null, error: { code: "PGRST" } }] },
    });
    expect(await obtenerCuotaAdmin(errorCuota.supabase, CUOTA_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const cuotaInvalida = crearClienteFalso({
      tablas: { cuotas: [{ data: { ...CUOTA_FILA, importe: "0" }, error: null }] },
    });
    expect(await obtenerCuotaAdmin(cuotaInvalida.supabase, CUOTA_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const socioAusente = crearClienteFalso({
      tablas: {
        cuotas: [{ data: CUOTA_FILA, error: null }],
        socios: [{ data: null, error: null }],
      },
    });
    expect(await obtenerCuotaAdmin(socioAusente.supabase, CUOTA_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const errorAplicaciones = crearClienteFalso({
      tablas: {
        cuotas: [{ data: CUOTA_FILA, error: null }],
        socios: [{ data: SOCIO, error: null }],
        pago_aplicaciones: [{ data: null, error: { code: "X" } }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
      },
    });
    expect(await obtenerCuotaAdmin(errorAplicaciones.supabase, CUOTA_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const errorEventos = crearClienteFalso({
      tablas: {
        cuotas: [{ data: CUOTA_FILA, error: null }],
        socios: [{ data: SOCIO, error: null }],
        pago_aplicaciones: [{ data: [], error: null }],
        cuotas_pagos_eventos: [{ data: null, error: { code: "X" } }],
      },
    });
    expect(await obtenerCuotaAdmin(errorEventos.supabase, CUOTA_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const errorPagos = crearClienteFalso({
      tablas: {
        cuotas: [{ data: CUOTA_FILA, error: null }],
        socios: [{ data: SOCIO, error: null }],
        pago_aplicaciones: [{ data: [APLICACION], error: null }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
        pagos: [{ data: null, error: { code: "X" } }],
      },
    });
    expect(await obtenerCuotaAdmin(errorPagos.supabase, CUOTA_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    expect(consoleErrorSpy).toHaveBeenCalled();
  });
});

describe("obtenerConfiguracionCuotaAdmin", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("devuelve la configuración vigente o null si no existe fila", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        cuotas_configuracion: [
          {
            data: {
              importe_mensual: "5200.00",
              actualizado_en: "2026-12-01T10:00:00.000Z",
              actualizado_por: ADMIN_ID,
            },
            error: null,
          },
        ],
      },
    });

    expect(await obtenerConfiguracionCuotaAdmin(cliente.supabase)).toEqual({
      ok: true,
      configuracion: {
        importeMensual: "5200.00",
        actualizadoEn: "2026-12-01T10:00:00.000Z",
        actualizadoPor: ADMIN_ID,
      },
    });
    expect(cliente.consultas.cuotas_configuracion?.[0]?.eq).toHaveBeenCalledWith("id", 1);

    const vacia = crearClienteFalso({
      tablas: { cuotas_configuracion: [{ data: null, error: null }] },
    });
    expect(await obtenerConfiguracionCuotaAdmin(vacia.supabase)).toEqual({
      ok: true,
      configuracion: null,
    });
  });

  it("normaliza importes numéricos de PostgREST", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        cuotas_configuracion: [
          {
            data: {
              importe_mensual: 25000,
              actualizado_en: "2026-12-01T10:00:00.000Z",
              actualizado_por: ADMIN_ID,
            },
            error: null,
          },
        ],
      },
    });

    expect(await obtenerConfiguracionCuotaAdmin(cliente.supabase)).toEqual({
      ok: true,
      configuracion: {
        importeMensual: "25000.00",
        actualizadoEn: "2026-12-01T10:00:00.000Z",
        actualizadoPor: ADMIN_ID,
      },
    });
  });

  it("devuelve error ante fallo de consulta o formato inesperado", async () => {
    const conError = crearClienteFalso({
      tablas: { cuotas_configuracion: [{ data: null, error: { code: "X" } }] },
    });
    expect(await obtenerConfiguracionCuotaAdmin(conError.supabase)).toEqual({ ok: false });

    const invalida = crearClienteFalso({
      tablas: {
        cuotas_configuracion: [
          {
            data: {
              importe_mensual: "cinco mil",
              actualizado_en: "x",
              actualizado_por: null,
            },
            error: null,
          },
        ],
      },
    });
    expect(await obtenerConfiguracionCuotaAdmin(invalida.supabase)).toEqual({ ok: false });

    const importeConDecimalesInvalidos = crearClienteFalso({
      tablas: {
        cuotas_configuracion: [
          {
            data: {
              importe_mensual: 25000.123,
              actualizado_en: "2026-12-01T10:00:00.000Z",
              actualizado_por: ADMIN_ID,
            },
            error: null,
          },
        ],
      },
    });
    expect(
      await obtenerConfiguracionCuotaAdmin(importeConDecimalesInvalidos.supabase),
    ).toEqual({ ok: false });

    const importeNegativo = crearClienteFalso({
      tablas: {
        cuotas_configuracion: [
          {
            data: {
              importe_mensual: -25000,
              actualizado_en: "2026-12-01T10:00:00.000Z",
              actualizado_por: ADMIN_ID,
            },
            error: null,
          },
        ],
      },
    });
    expect(await obtenerConfiguracionCuotaAdmin(importeNegativo.supabase)).toEqual({
      ok: false,
    });
    expect(consoleErrorSpy).toHaveBeenCalled();
  });
});
