import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearClienteFalso } from "@/test/supabase-fake";
import {
  COLUMNAS_PAGO_ADMIN,
  buscarSociosParaPago,
  consultarSaldosSocioAdmin,
  construirUrlPagos,
  etiquetaEstadoPago,
  interpretarFiltrosPagos,
  listarPagosAdmin,
  obtenerPagoAdmin,
  type FiltrosPagos,
} from "./admin-pagos";

const SOCIO_ID = "11111111-1111-4111-8111-111111111111";
const SOCIO_ID_2 = "22222222-2222-4222-8222-222222222222";
const PAGO_ID = "33333333-3333-4333-8333-333333333333";
const CUOTA_ID = "44444444-4444-4444-8444-444444444444";
const ADMIN_ID = "55555555-5555-4555-8555-555555555555";

const SOCIO = {
  id: SOCIO_ID,
  nombre: "Ana",
  apellido: "Pérez",
  dni: "12345678",
  estado: "aprobada",
  membresia_estado: "activa",
};

const SOCIO_2 = {
  id: SOCIO_ID_2,
  nombre: "Bruno",
  apellido: "Gómez",
  dni: "23456789",
  estado: "aprobada",
  membresia_estado: "inactiva",
};

const PAGO_FILA = {
  id: PAGO_ID,
  socio_id: SOCIO_ID,
  importe: "5000.00",
  fecha_pago: "2026-11-12",
  observaciones: "Pago en efectivo",
  registrado_por: ADMIN_ID,
  creado_en: "2026-11-12T15:00:00.000Z",
  anulado_en: null,
  anulado_por: null,
  motivo_anulacion: null,
};

const APLICACION = {
  id: 10,
  pago_id: PAGO_ID,
  cuota_id: CUOTA_ID,
  importe: "1500.00",
  aplicado_por: ADMIN_ID,
  creado_en: "2026-11-12T15:00:00.000Z",
  revertida_en: null,
  revertida_por: null,
  motivo_reversion: null,
};

const EVENTO = {
  id: 20,
  socio_id: SOCIO_ID,
  cuota_id: null,
  pago_id: PAGO_ID,
  aplicacion_id: null,
  tipo_evento: "pago_registrado",
  actor_user_id: ADMIN_ID,
  actor_tipo: "admin",
  motivo: null,
  detalle: { importe: "5000.00", fecha_pago: "2026-11-12" },
  creado_en: "2026-11-12T15:00:00.000Z",
};

const CUOTA_REFERENCIA = {
  id: CUOTA_ID,
  periodo: "2026-11",
  importe: "5000.00",
  fecha_vencimiento: "2026-11-10",
  estado: "vencida",
};

function filtrosVacios(overrides: Partial<FiltrosPagos> = {}): FiltrosPagos {
  return {
    busqueda: "",
    estado: null,
    socioId: null,
    pagina: 1,
    ...overrides,
  };
}

describe("admin-pagos: filtros, URLs y etiquetas", () => {
  it("interpreta filtros válidos y toma el primer valor de arreglos", () => {
    expect(
      interpretarFiltrosPagos({
        q: ["  Ana  ", "otro"],
        estado: "anulado",
        socioId: SOCIO_ID,
        pagina: "4",
      }),
    ).toEqual({
      busqueda: "Ana",
      estado: "anulado",
      socioId: SOCIO_ID,
      pagina: 4,
    });
  });

  it("descarta filtros inválidos y normaliza la búsqueda", () => {
    expect(interpretarFiltrosPagos()).toEqual(filtrosVacios());
    expect(
      interpretarFiltrosPagos({
        q: " 23.456.789 ",
        estado: "otro",
        socioId: "invalido",
        pagina: "x",
      }),
    ).toEqual({
      busqueda: "23456789",
      estado: null,
      socioId: null,
      pagina: 1,
    });
  });

  it("construye URLs de pagos conservando filtros y omitiendo la página 1", () => {
    expect(construirUrlPagos(filtrosVacios())).toBe("/admin/socios/pagos");

    const filtros = filtrosVacios({
      busqueda: "Ana",
      estado: "activo",
      socioId: SOCIO_ID,
      pagina: 1,
    });
    expect(construirUrlPagos(filtros)).toBe(
      `/admin/socios/pagos?q=Ana&estado=activo&socioId=${SOCIO_ID}`,
    );
    expect(construirUrlPagos(filtros, 3)).toBe(
      `/admin/socios/pagos?q=Ana&estado=activo&socioId=${SOCIO_ID}&pagina=3`,
    );
  });

  it("devuelve etiquetas de estado de pago", () => {
    expect(etiquetaEstadoPago("activo")).toBe("Activo");
    expect(etiquetaEstadoPago("anulado")).toBe("Anulado");
  });
});

describe("listarPagosAdmin", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("lista pagos con importe aplicado y saldo disponible calculados en centavos", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        pagos: [
          {
            data: [PAGO_FILA],
            error: null,
            count: 21,
          },
        ],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [
          {
            data: [
              { pago_id: PAGO_ID, importe: "1500.00" },
              { pago_id: PAGO_ID, importe: "500.25" },
            ],
            error: null,
          },
        ],
      },
    });

    const resultado = await listarPagosAdmin(
      cliente.supabase,
      filtrosVacios({ estado: "activo", socioId: SOCIO_ID, pagina: 2 }),
    );

    expect(resultado).toEqual({
      ok: true,
      total: 21,
      totalPaginas: 2,
      pagos: [
        {
          id: PAGO_ID,
          socioId: SOCIO_ID,
          importe: "5000.00",
          fechaPago: "2026-11-12",
          observaciones: "Pago en efectivo",
          registradoPor: ADMIN_ID,
          creadoEn: PAGO_FILA.creado_en,
          estado: "activo",
          anuladoEn: null,
          anuladoPor: null,
          motivoAnulacion: null,
          importeAplicado: "2000.25",
          saldoDisponible: "2999.75",
          socio: SOCIO,
        },
      ],
    });

    const consulta = cliente.consultas.pagos?.[0];
    expect(consulta?.select).toHaveBeenCalledWith(COLUMNAS_PAGO_ADMIN, { count: "exact" });
    expect(consulta?.is).toHaveBeenCalledWith("anulado_en", null);
    expect(consulta?.eq).toHaveBeenCalledWith("socio_id", SOCIO_ID);
    expect(consulta?.range).toHaveBeenCalledWith(20, 39);
  });

  it("normaliza importes numéricos de PostgREST en pagos y aplicaciones", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        pagos: [{ data: [{ ...PAGO_FILA, importe: 5200 }], error: null, count: 1 }],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [
          {
            data: [
              { pago_id: PAGO_ID, importe: 1500.5 },
              { pago_id: PAGO_ID, importe: 500.25 },
            ],
            error: null,
          },
        ],
      },
    });

    const resultado = await listarPagosAdmin(cliente.supabase, filtrosVacios());

    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;
    expect(resultado.pagos[0]?.importe).toBe("5200.00");
    expect(resultado.pagos[0]?.importeAplicado).toBe("2000.75");
    expect(resultado.pagos[0]?.saldoDisponible).toBe("3199.25");
  });

  it("fuerza aplicado y saldo en cero para pagos anulados y filtra por anulados", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        pagos: [
          {
            data: [
              PAGO_FILA,
              {
                ...PAGO_FILA,
                id: "66666666-6666-4666-8666-666666666666",
                socio_id: SOCIO_ID_2,
                anulado_en: "2026-12-01T10:00:00.000Z",
                anulado_por: ADMIN_ID,
                motivo_anulacion: "Error de carga",
              },
            ],
            error: null,
            count: 2,
          },
        ],
        socios: [{ data: [SOCIO, SOCIO_2], error: null }],
        pago_aplicaciones: [
          {
            data: [
              { pago_id: PAGO_ID, importe: "1000.00" },
              { pago_id: "66666666-6666-4666-8666-666666666666", importe: "5000.00" },
            ],
            error: null,
          },
        ],
      },
    });

    const resultado = await listarPagosAdmin(
      cliente.supabase,
      filtrosVacios({ estado: "anulado" }),
    );

    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;
    expect(resultado.pagos[0]?.importeAplicado).toBe("1000.00");
    expect(resultado.pagos[0]?.saldoDisponible).toBe("4000.00");
    expect(resultado.pagos[1]?.estado).toBe("anulado");
    expect(resultado.pagos[1]?.importeAplicado).toBe("0.00");
    expect(resultado.pagos[1]?.saldoDisponible).toBe("0.00");
    expect(cliente.consultas.pagos?.[0]?.not).toHaveBeenCalledWith("anulado_en", "is", null);
  });

  it("busca socios por texto y devuelve vacío si no hay coincidencias", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        socios: [
          { data: [{ id: SOCIO_ID }], error: null },
          { data: [SOCIO], error: null },
        ],
        pagos: [{ data: [PAGO_FILA], error: null, count: 1 }],
        pago_aplicaciones: [{ data: [], error: null }],
      },
    });

    const resultado = await listarPagosAdmin(
      cliente.supabase,
      filtrosVacios({ busqueda: "Ana" }),
    );
    expect(resultado.ok).toBe(true);
    expect(cliente.consultas.pagos?.[0]?.in).toHaveBeenCalledWith("socio_id", [SOCIO_ID]);

    const sinResultados = crearClienteFalso({
      tablas: { socios: [{ data: [], error: null }] },
    });
    expect(
      await listarPagosAdmin(sinResultados.supabase, filtrosVacios({ busqueda: "Nadie" })),
    ).toEqual({ ok: true, pagos: [], total: 0, totalPaginas: 0 });
    expect(sinResultados.from).toHaveBeenCalledTimes(1);

    const vacio = crearClienteFalso({
      tablas: { pagos: [{ data: [], error: null, count: 0 }] },
    });
    expect(await listarPagosAdmin(vacio.supabase, filtrosVacios())).toEqual({
      ok: true,
      pagos: [],
      total: 0,
      totalPaginas: 0,
    });
  });

  it("propaga errores de consulta, socios, aplicaciones y formato inválido", async () => {
    const errorPagos = crearClienteFalso({
      tablas: { pagos: [{ data: null, error: { code: "X" } }] },
    });
    expect(await listarPagosAdmin(errorPagos.supabase, filtrosVacios())).toEqual({ ok: false });

    const errorBusqueda = crearClienteFalso({
      tablas: { socios: [{ data: null, error: { code: "X" } }] },
    });
    expect(
      await listarPagosAdmin(errorBusqueda.supabase, filtrosVacios({ busqueda: "Ana" })),
    ).toEqual({ ok: false });

    const filaInvalida = crearClienteFalso({
      tablas: { pagos: [{ data: [{ ...PAGO_FILA, importe: "5" }], error: null, count: 1 }] },
    });
    expect(await listarPagosAdmin(filaInvalida.supabase, filtrosVacios())).toEqual({
      ok: false,
    });

    const errorSocios = crearClienteFalso({
      tablas: {
        pagos: [{ data: [PAGO_FILA], error: null, count: 1 }],
        socios: [{ data: null, error: { code: "X" } }],
      },
    });
    expect(await listarPagosAdmin(errorSocios.supabase, filtrosVacios())).toEqual({ ok: false });

    const socioAusente = crearClienteFalso({
      tablas: {
        pagos: [{ data: [PAGO_FILA], error: null, count: 1 }],
        socios: [{ data: [], error: null }],
        pago_aplicaciones: [{ data: [], error: null }],
      },
    });
    expect(await listarPagosAdmin(socioAusente.supabase, filtrosVacios())).toEqual({
      ok: false,
    });

    const errorAplicaciones = crearClienteFalso({
      tablas: {
        pagos: [{ data: [PAGO_FILA], error: null, count: 1 }],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [{ data: null, error: { code: "X" } }],
      },
    });
    expect(await listarPagosAdmin(errorAplicaciones.supabase, filtrosVacios())).toEqual({
      ok: false,
    });

    const aplicacionInvalida = crearClienteFalso({
      tablas: {
        pagos: [{ data: [PAGO_FILA], error: null, count: 1 }],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [{ data: [{ pago_id: PAGO_ID, importe: "mal" }], error: null }],
      },
    });
    expect(await listarPagosAdmin(aplicacionInvalida.supabase, filtrosVacios())).toEqual({
      ok: false,
    });

    expect(consoleErrorSpy).toHaveBeenCalled();
  });
});

describe("obtenerPagoAdmin", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("devuelve el detalle con aplicaciones, cuotas referenciadas y eventos", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        pagos: [{ data: PAGO_FILA, error: null }],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [
          {
            data: [
              APLICACION,
              {
                ...APLICACION,
                id: 11,
                importe: "2000.00",
                revertida_en: "2026-12-01T10:00:00.000Z",
                revertida_por: ADMIN_ID,
                motivo_reversion: "Pago anulado",
              },
            ],
            error: null,
          },
        ],
        cuotas_pagos_eventos: [{ data: [EVENTO], error: null }],
        cuotas: [{ data: [CUOTA_REFERENCIA], error: null }],
      },
    });

    const resultado = await obtenerPagoAdmin(cliente.supabase, PAGO_ID);

    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;

    expect(resultado.detalle.pago.importeAplicado).toBe("1500.00");
    expect(resultado.detalle.pago.saldoDisponible).toBe("3500.00");
    expect(resultado.detalle.pago.estado).toBe("activo");
    expect(resultado.detalle.aplicaciones).toEqual([
      {
        ...APLICACION,
        estado: "activa",
        cuota: {
          id: CUOTA_ID,
          periodo: "2026-11",
          importe: "5000.00",
          fechaVencimiento: "2026-11-10",
          estado: "vencida",
        },
      },
      {
        ...APLICACION,
        id: 11,
        importe: "2000.00",
        revertida_en: "2026-12-01T10:00:00.000Z",
        revertida_por: ADMIN_ID,
        motivo_reversion: "Pago anulado",
        estado: "revertida",
        cuota: {
          id: CUOTA_ID,
          periodo: "2026-11",
          importe: "5000.00",
          fechaVencimiento: "2026-11-10",
          estado: "vencida",
        },
      },
    ]);
    expect(resultado.detalle.eventos).toEqual([EVENTO]);
  });

  it("normaliza importes numéricos de PostgREST en pago, aplicaciones y cuotas", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        pagos: [{ data: { ...PAGO_FILA, importe: 5200 }, error: null }],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [{ data: [{ ...APLICACION, importe: 1500.5 }], error: null }],
        cuotas_pagos_eventos: [{ data: [EVENTO], error: null }],
        cuotas: [{ data: [{ ...CUOTA_REFERENCIA, importe: 5200 }], error: null }],
      },
    });

    const resultado = await obtenerPagoAdmin(cliente.supabase, PAGO_ID);

    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;
    expect(resultado.detalle.pago.importe).toBe("5200.00");
    expect(resultado.detalle.pago.importeAplicado).toBe("1500.50");
    expect(resultado.detalle.pago.saldoDisponible).toBe("3699.50");
    expect(resultado.detalle.aplicaciones[0]?.importe).toBe("1500.50");
    expect(resultado.detalle.aplicaciones[0]?.cuota?.importe).toBe("5200.00");
  });

  it("rechaza importes numéricos inválidos devueltos por PostgREST", async () => {
    const pagoConDecimalesInvalidos = crearClienteFalso({
      tablas: { pagos: [{ data: { ...PAGO_FILA, importe: 5200.125 }, error: null }] },
    });
    expect(await obtenerPagoAdmin(pagoConDecimalesInvalidos.supabase, PAGO_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const pagoNegativo = crearClienteFalso({
      tablas: { pagos: [{ data: { ...PAGO_FILA, importe: -5200 }, error: null }] },
    });
    expect(await obtenerPagoAdmin(pagoNegativo.supabase, PAGO_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const aplicacionConDecimalesInvalidos = crearClienteFalso({
      tablas: {
        pagos: [{ data: PAGO_FILA, error: null }],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [{ data: [{ ...APLICACION, importe: 1500.555 }], error: null }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
      },
    });
    expect(
      await obtenerPagoAdmin(aplicacionConDecimalesInvalidos.supabase, PAGO_ID),
    ).toEqual({
      ok: false,
      motivo: "error",
    });
  });

  it("muestra pago anulado sin saldo aplicado y permite cuotas ausentes", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        pagos: [
          {
            data: {
              ...PAGO_FILA,
              anulado_en: "2026-12-01T10:00:00.000Z",
              anulado_por: ADMIN_ID,
              motivo_anulacion: "Error de carga",
            },
            error: null,
          },
        ],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [{ data: [APLICACION], error: null }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
        cuotas: [{ data: [], error: null }],
      },
    });

    const resultado = await obtenerPagoAdmin(cliente.supabase, PAGO_ID);
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.detalle.pago.estado).toBe("anulado");
      expect(resultado.detalle.pago.importeAplicado).toBe("0.00");
      expect(resultado.detalle.pago.saldoDisponible).toBe("0.00");
      expect(resultado.detalle.aplicaciones[0]?.cuota).toBeNull();
    }
  });

  it("devuelve no_encontrado si el pago no existe", async () => {
    const cliente = crearClienteFalso({
      tablas: { pagos: [{ data: null, error: null }] },
    });
    expect(await obtenerPagoAdmin(cliente.supabase, PAGO_ID)).toEqual({
      ok: false,
      motivo: "no_encontrado",
    });
  });

  it("devuelve error ante fallos de consulta o datos inválidos", async () => {
    const errorPago = crearClienteFalso({
      tablas: { pagos: [{ data: null, error: { code: "X" } }] },
    });
    expect(await obtenerPagoAdmin(errorPago.supabase, PAGO_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const pagoInvalido = crearClienteFalso({
      tablas: { pagos: [{ data: { ...PAGO_FILA, importe: "x" }, error: null }] },
    });
    expect(await obtenerPagoAdmin(pagoInvalido.supabase, PAGO_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const sociosError = crearClienteFalso({
      tablas: {
        pagos: [{ data: PAGO_FILA, error: null }],
        socios: [{ data: null, error: { code: "X" } }],
      },
    });
    expect(await obtenerPagoAdmin(sociosError.supabase, PAGO_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const socioAusente = crearClienteFalso({
      tablas: {
        pagos: [{ data: PAGO_FILA, error: null }],
        socios: [{ data: [], error: null }],
      },
    });
    expect(await obtenerPagoAdmin(socioAusente.supabase, PAGO_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const errorAplicaciones = crearClienteFalso({
      tablas: {
        pagos: [{ data: PAGO_FILA, error: null }],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [{ data: null, error: { code: "X" } }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
      },
    });
    expect(await obtenerPagoAdmin(errorAplicaciones.supabase, PAGO_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const errorEventos = crearClienteFalso({
      tablas: {
        pagos: [{ data: PAGO_FILA, error: null }],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [{ data: [], error: null }],
        cuotas_pagos_eventos: [{ data: null, error: { code: "X" } }],
      },
    });
    expect(await obtenerPagoAdmin(errorEventos.supabase, PAGO_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const errorCuotas = crearClienteFalso({
      tablas: {
        pagos: [{ data: PAGO_FILA, error: null }],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [{ data: [APLICACION], error: null }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
        cuotas: [{ data: null, error: { code: "X" } }],
      },
    });
    expect(await obtenerPagoAdmin(errorCuotas.supabase, PAGO_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    const aplicacionInvalida = crearClienteFalso({
      tablas: {
        pagos: [{ data: PAGO_FILA, error: null }],
        socios: [{ data: [SOCIO], error: null }],
        pago_aplicaciones: [{ data: [{ ...APLICACION, importe: "no" }], error: null }],
        cuotas_pagos_eventos: [{ data: [], error: null }],
      },
    });
    expect(await obtenerPagoAdmin(aplicacionInvalida.supabase, PAGO_ID)).toEqual({
      ok: false,
      motivo: "error",
    });

    expect(consoleErrorSpy).toHaveBeenCalled();
  });
});

describe("buscarSociosParaPago y consultarSaldosSocioAdmin", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("devuelve socios en el orden de los IDs encontrados y limita la búsqueda a 20", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        socios: [
          { data: [{ id: SOCIO_ID_2 }, { id: SOCIO_ID }, { id: "ausente" }], error: null },
          { data: [SOCIO, SOCIO_2], error: null },
        ],
      },
    });

    const resultado = await buscarSociosParaPago(cliente.supabase, "Ana");

    expect(resultado).toEqual({ ok: true, socios: [SOCIO_2, SOCIO] });
    expect(cliente.consultas.socios?.[0]?.limit).toHaveBeenCalledWith(20);
    expect(cliente.consultas.socios?.[0]?.or).toHaveBeenCalledWith(
      "nombre.ilike.%Ana%,apellido.ilike.%Ana%,dni.ilike.%Ana%",
    );
  });

  it("devuelve listas vacías o error en la búsqueda de socios", async () => {
    const clienteVacio = crearClienteFalso({});
    expect(await buscarSociosParaPago(clienteVacio.supabase, "")).toEqual({
      ok: true,
      socios: [],
    });
    expect(clienteVacio.from).not.toHaveBeenCalled();

    const sinIds = crearClienteFalso({
      tablas: { socios: [{ data: [], error: null }] },
    });
    expect(await buscarSociosParaPago(sinIds.supabase, "Nadie")).toEqual({
      ok: true,
      socios: [],
    });

    const errorBusqueda = crearClienteFalso({
      tablas: { socios: [{ data: null, error: { code: "X" } }] },
    });
    expect(await buscarSociosParaPago(errorBusqueda.supabase, "Ana")).toEqual({ ok: false });

    const errorResumen = crearClienteFalso({
      tablas: {
        socios: [
          { data: [{ id: SOCIO_ID }], error: null },
          { data: null, error: { code: "X" } },
        ],
      },
    });
    expect(await buscarSociosParaPago(errorResumen.supabase, "Ana")).toEqual({ ok: false });
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it("consulta saldos mediante la RPC existente y valida el socio consultado", async () => {
    const saldos = {
      socio_id: SOCIO_ID,
      fecha_referencia: "2026-12-25",
      resumen: {
        total_cuotas: "5000.00",
        total_pagado: "1000.00",
        saldo_pendiente: "4000.00",
        cuotas_impagas: 1,
      },
      cuotas: [
        {
          id: CUOTA_ID,
          periodo: "2026-11",
          importe: "5000.00",
          pagado: "1000.00",
          saldo: "4000.00",
          fecha_vencimiento: "2026-11-10",
          fecha_gracia_hasta: "2026-11-15",
          estado: "vencida",
        },
      ],
      pagos: [],
      aplicaciones: [],
    };

    const cliente = crearClienteFalso({
      rpc: async (nombre, parametros) => {
        if (nombre === "consultar_saldos_socio" && parametros?.p_socio_id === SOCIO_ID) {
          return { data: saldos, error: null };
        }
        return { data: null, error: { message: "inesperado" } };
      },
    });

    expect(await consultarSaldosSocioAdmin(cliente.supabase, SOCIO_ID)).toEqual({
      ok: true,
      saldos,
    });
    expect(cliente.rpc).toHaveBeenCalledWith("consultar_saldos_socio", { p_socio_id: SOCIO_ID });
  });

  it("devuelve error si la RPC falla, lanza excepción o devuelve otro socio/formato", async () => {
    const conError = crearClienteFalso({
      rpc: async () => ({ data: null, error: { code: "X" } }),
    });
    expect(await consultarSaldosSocioAdmin(conError.supabase, SOCIO_ID)).toEqual({ ok: false });

    const lanza = crearClienteFalso({
      rpc: async () => {
        throw new Error("boom");
      },
    });
    expect(await consultarSaldosSocioAdmin(lanza.supabase, SOCIO_ID)).toEqual({ ok: false });

    const formatoInvalido = crearClienteFalso({
      rpc: async () => ({ data: { socio_id: SOCIO_ID }, error: null }),
    });
    expect(await consultarSaldosSocioAdmin(formatoInvalido.supabase, SOCIO_ID)).toEqual({
      ok: false,
    });

    const otroSocio = crearClienteFalso({
      rpc: async () => ({
        data: {
          socio_id: SOCIO_ID_2,
          fecha_referencia: "2026-12-25",
          resumen: {
            total_cuotas: "0.00",
            total_pagado: "0.00",
            saldo_pendiente: "0.00",
            cuotas_impagas: 0,
          },
          cuotas: [],
          pagos: [],
          aplicaciones: [],
        },
        error: null,
      }),
    });
    expect(await consultarSaldosSocioAdmin(otroSocio.supabase, SOCIO_ID)).toEqual({ ok: false });
    expect(consoleErrorSpy).toHaveBeenCalled();
  });
});
