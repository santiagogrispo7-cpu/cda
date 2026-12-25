import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COLUMNAS_DETALLE_SOCIO,
  COLUMNAS_HISTORIAL_MEMBRESIA,
  COLUMNAS_LISTADO_SOCIOS,
  ETIQUETAS_ESTADO_MEMBRESIA,
  ETIQUETAS_ESTADO_SOLICITUD,
  ESTADOS_MEMBRESIA,
  SIN_MEMBRESIA,
  estadosMembresiaDisponibles,
  etiquetaEstadoMembresia,
  interpretarFiltrosSocios,
  listarSociosAdmin,
  normalizarBusqueda,
  obtenerHistorialMembresia,
  obtenerSocioAdmin,
} from "./admin-socios";

const SOCIO_LISTADO = {
  id: "11111111-1111-4111-8111-111111111111",
  nombre: "Ana",
  apellido: "Pérez",
  dni: "12345678",
  estado: "aprobada",
  membresia_estado: "activa",
  created_at: "2026-12-20T12:00:00.000Z",
};

const SOCIO_PENDIENTE = {
  id: "22222222-2222-4222-8222-222222222222",
  nombre: "Bruno",
  apellido: "Gómez",
  dni: "23456789",
  estado: "pendiente",
  membresia_estado: null,
  created_at: "2026-12-22T12:00:00.000Z",
};

const SOCIO_DETALLE = {
  id: "11111111-1111-4111-8111-111111111111",
  nombre: "Ana",
  apellido: "Pérez",
  dni: "12345678",
  fecha_nacimiento: "1990-01-01",
  telefono: "1122334455",
  email: "ana@club.org",
  rol: "socio",
  estado: "aprobada",
  membresia_estado: "activa",
  membresia_actualizada_en: "2026-12-21T12:00:00.000Z",
  membresia_actualizada_por: "33333333-3333-4333-8333-333333333333",
  motivo_rechazo: null,
  revisado_en: "2026-12-21T12:00:00.000Z",
  confirmado_en: "2026-12-20T12:00:00.000Z",
  expira_en: null,
  created_at: "2026-12-20T11:00:00.000Z",
  updated_at: "2026-12-21T12:00:00.000Z",
};

const EVENTO_MEMBRESIA = {
  id: 2,
  estado_anterior: "activa",
  estado_nuevo: "inactiva",
  actor_user_id: "33333333-3333-4333-8333-333333333333",
  actor_tipo: "admin",
  motivo: "Decisión de la comisión directiva",
  creado_en: "2026-12-22T15:30:00.000Z",
};

function crearClienteListado(data: unknown, error: unknown = null) {
  const order = vi.fn().mockResolvedValue({ data, error });
  const builder = {
    select: vi.fn(),
    eq: vi.fn(),
    or: vi.fn(),
    order,
  };
  builder.select.mockReturnValue(builder);
  builder.eq.mockReturnValue(builder);
  builder.or.mockReturnValue(builder);
  const from = vi.fn().mockReturnValue(builder);

  return {
    cliente: { from } as unknown as SupabaseClient,
    from,
    select: builder.select,
    eq: builder.eq,
    or: builder.or,
    order,
  };
}

function crearClienteDetalle(data: unknown, error: unknown = null) {
  const maybeSingle = vi.fn().mockResolvedValue({ data, error });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });

  return {
    cliente: { from } as unknown as SupabaseClient,
    from,
    select,
    eq,
    maybeSingle,
  };
}

function crearClienteHistorial(data: unknown, error: unknown = null) {
  const segundoOrder = vi.fn().mockResolvedValue({ data, error });
  const primerOrder = vi.fn().mockReturnValue({ order: segundoOrder });
  const eq = vi.fn().mockReturnValue({ order: primerOrder });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });

  return {
    cliente: { from } as unknown as SupabaseClient,
    from,
    select,
    eq,
    primerOrder,
    segundoOrder,
  };
}

describe("estados de socios en el panel admin", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("etiqueta los estados de solicitud y de membresía por separado", () => {
    expect(ETIQUETAS_ESTADO_SOLICITUD).toEqual({
      pendiente: "Pendiente",
      aprobada: "Aprobada",
      rechazada: "Rechazada",
      expirada: "Expirada",
    });
    expect(ESTADOS_MEMBRESIA).toEqual(["activa", "inactiva", "baja"]);
    expect(ETIQUETAS_ESTADO_MEMBRESIA).toEqual({
      activa: "Activa",
      inactiva: "Inactiva",
      baja: "Baja",
    });
    expect(SIN_MEMBRESIA).toBe("Sin membresía");
    expect(etiquetaEstadoMembresia(null)).toBe("Sin membresía");
    expect(etiquetaEstadoMembresia("activa")).toBe("Activa");
    expect(etiquetaEstadoMembresia("inactiva")).toBe("Inactiva");
    expect(etiquetaEstadoMembresia("baja")).toBe("Baja");
  });

  it("ofrece únicamente transiciones a estados distintos del actual", () => {
    expect(estadosMembresiaDisponibles("activa")).toEqual(["inactiva", "baja"]);
    expect(estadosMembresiaDisponibles("inactiva")).toEqual(["activa", "baja"]);
    expect(estadosMembresiaDisponibles("baja")).toEqual(["activa", "inactiva"]);
    expect(estadosMembresiaDisponibles(null)).toEqual([]);
  });

  it("normaliza la búsqueda y elimina caracteres reservados del filtro", () => {
    expect(normalizarBusqueda("  Ana, (Pérez)  ")).toBe("Ana Pérez");
    expect(normalizarBusqueda("12.345.678")).toBe("12345678");
    expect(normalizarBusqueda("30-12345678-9")).toBe("30123456789");
    expect(normalizarBusqueda("a".repeat(80))).toHaveLength(60);
    expect(normalizarBusqueda(undefined)).toBe("");
  });

  it("interpreta filtros válidos de solicitud y de membresía sin cruzarlos", () => {
    expect(
      interpretarFiltrosSocios({
        q: ["Ana", "Pérez"],
        solicitud: "aprobada",
        membresia: "inactiva",
      }),
    ).toEqual({
      busqueda: "Ana",
      solicitud: "aprobada",
      membresia: "inactiva",
    });

    for (const estadoMembresia of ESTADOS_MEMBRESIA) {
      expect(interpretarFiltrosSocios({ solicitud: estadoMembresia }).solicitud).toBeNull();
      expect(interpretarFiltrosSocios({ membresia: estadoMembresia }).membresia).toBe(
        estadoMembresia,
      );
    }

    for (const estadoSolicitud of ["pendiente", "aprobada", "rechazada", "expirada"]) {
      expect(interpretarFiltrosSocios({ membresia: estadoSolicitud }).membresia).toBeNull();
    }

    expect(interpretarFiltrosSocios({ solicitud: "cancelada" }).solicitud).toBeNull();
    expect(interpretarFiltrosSocios({ membresia: "suspendida" }).membresia).toBeNull();
    expect(interpretarFiltrosSocios()).toEqual({
      busqueda: "",
      solicitud: null,
      membresia: null,
    });
  });

  it("lista socios seleccionando columnas reales y filtrando por solicitud y membresía", async () => {
    const mock = crearClienteListado([SOCIO_LISTADO]);

    const resultado = await listarSociosAdmin(mock.cliente, {
      busqueda: "Ana",
      solicitud: "aprobada",
      membresia: "activa",
    });

    expect(resultado).toEqual({ ok: true, socios: [SOCIO_LISTADO] });
    expect(mock.from).toHaveBeenCalledWith("socios");
    expect(mock.select).toHaveBeenCalledWith(COLUMNAS_LISTADO_SOCIOS);
    expect(COLUMNAS_LISTADO_SOCIOS).toContain("membresia_estado");
    expect(mock.eq).toHaveBeenNthCalledWith(1, "estado", "aprobada");
    expect(mock.eq).toHaveBeenNthCalledWith(2, "membresia_estado", "activa");
    expect(mock.or).toHaveBeenCalledWith(
      "nombre.ilike.%Ana%,apellido.ilike.%Ana%,dni.ilike.%Ana%",
    );
    expect(mock.order).toHaveBeenCalledWith("created_at", { ascending: false });
  });

  it("filtra solo por membresía cuando no hay filtro de solicitud", async () => {
    const mock = crearClienteListado([SOCIO_PENDIENTE]);

    const resultado = await listarSociosAdmin(mock.cliente, {
      busqueda: "",
      solicitud: null,
      membresia: "baja",
    });

    expect(resultado).toEqual({ ok: true, socios: [SOCIO_PENDIENTE] });
    expect(mock.eq).toHaveBeenCalledTimes(1);
    expect(mock.eq).toHaveBeenCalledWith("membresia_estado", "baja");
    expect(mock.or).not.toHaveBeenCalled();
  });

  it("no aplica filtros de estado, membresía ni búsqueda cuando están vacíos", async () => {
    const mock = crearClienteListado([]);

    const resultado = await listarSociosAdmin(mock.cliente, {
      busqueda: "",
      solicitud: null,
      membresia: null,
    });

    expect(resultado).toEqual({ ok: true, socios: [] });
    expect(mock.eq).not.toHaveBeenCalled();
    expect(mock.or).not.toHaveBeenCalled();
  });

  it("acepta socios sin membresía y devuelve error seguro si falla la consulta o llegan filas inválidas", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const sinMembresia = crearClienteListado([SOCIO_PENDIENTE]);
    await expect(
      listarSociosAdmin(sinMembresia.cliente, {
        busqueda: "",
        solicitud: null,
        membresia: null,
      }),
    ).resolves.toEqual({ ok: true, socios: [SOCIO_PENDIENTE] });

    const conError = crearClienteListado(null, { code: "57014", message: "detalle interno" });
    await expect(
      listarSociosAdmin(conError.cliente, { busqueda: "", solicitud: null, membresia: null }),
    ).resolves.toEqual({ ok: false });
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain("detalle interno");

    const conSolicitudInvalida = crearClienteListado([{ ...SOCIO_LISTADO, estado: "activa" }]);
    await expect(
      listarSociosAdmin(conSolicitudInvalida.cliente, {
        busqueda: "",
        solicitud: null,
        membresia: null,
      }),
    ).resolves.toEqual({ ok: false });

    const conMembresiaInvalida = crearClienteListado([
      { ...SOCIO_LISTADO, membresia_estado: "aprobada" },
    ]);
    await expect(
      listarSociosAdmin(conMembresiaInvalida.cliente, {
        busqueda: "",
        solicitud: null,
        membresia: null,
      }),
    ).resolves.toEqual({ ok: false });
  });

  it("obtiene la ficha del socio con las columnas reales de membresía y distingue inexistente de error", async () => {
    const encontrado = crearClienteDetalle(SOCIO_DETALLE);

    const resultado = await obtenerSocioAdmin(encontrado.cliente, SOCIO_DETALLE.id);

    expect(resultado).toEqual({ ok: true, socio: SOCIO_DETALLE });
    expect(encontrado.select).toHaveBeenCalledWith(COLUMNAS_DETALLE_SOCIO);
    expect(encontrado.eq).toHaveBeenCalledWith("id", SOCIO_DETALLE.id);
    expect(COLUMNAS_DETALLE_SOCIO).toContain("membresia_estado");
    expect(COLUMNAS_DETALLE_SOCIO).toContain("membresia_actualizada_en");
    expect(COLUMNAS_DETALLE_SOCIO).toContain("membresia_actualizada_por");

    const sinMembresia = crearClienteDetalle({
      ...SOCIO_DETALLE,
      estado: "pendiente",
      membresia_estado: null,
      membresia_actualizada_en: null,
      membresia_actualizada_por: null,
    });
    await expect(obtenerSocioAdmin(sinMembresia.cliente, SOCIO_DETALLE.id)).resolves.toEqual({
      ok: true,
      socio: {
        ...SOCIO_DETALLE,
        estado: "pendiente",
        membresia_estado: null,
        membresia_actualizada_en: null,
        membresia_actualizada_por: null,
      },
    });

    const inexistente = crearClienteDetalle(null);
    await expect(obtenerSocioAdmin(inexistente.cliente, SOCIO_DETALLE.id)).resolves.toEqual({
      ok: false,
      motivo: "no_encontrado",
    });

    const conError = crearClienteDetalle(null, { code: "08006" });
    await expect(obtenerSocioAdmin(conError.cliente, SOCIO_DETALLE.id)).resolves.toEqual({
      ok: false,
      motivo: "error",
    });

    const malformado = crearClienteDetalle({ ...SOCIO_DETALLE, estado: "activa" });
    await expect(obtenerSocioAdmin(malformado.cliente, SOCIO_DETALLE.id)).resolves.toEqual({
      ok: false,
      motivo: "error",
    });

    const membresiaMalformada = crearClienteDetalle({
      ...SOCIO_DETALLE,
      membresia_estado: "aprobada",
    });
    await expect(
      obtenerSocioAdmin(membresiaMalformada.cliente, SOCIO_DETALLE.id),
    ).resolves.toEqual({
      ok: false,
      motivo: "error",
    });
  });

  it("obtiene el historial de membresía ordenado del más reciente al más antiguo", async () => {
    const mock = crearClienteHistorial([EVENTO_MEMBRESIA]);

    const resultado = await obtenerHistorialMembresia(mock.cliente, SOCIO_DETALLE.id);

    expect(resultado).toEqual({ ok: true, eventos: [EVENTO_MEMBRESIA] });
    expect(mock.from).toHaveBeenCalledWith("socios_membresia_eventos");
    expect(mock.select).toHaveBeenCalledWith(COLUMNAS_HISTORIAL_MEMBRESIA);
    expect(mock.eq).toHaveBeenCalledWith("socio_id", SOCIO_DETALLE.id);
    expect(mock.primerOrder).toHaveBeenCalledWith("creado_en", { ascending: false });
    expect(mock.segundoOrder).toHaveBeenCalledWith("id", { ascending: false });
  });

  it("devuelve error seguro si falla el historial o llegan eventos inválidos", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const conError = crearClienteHistorial(null, { code: "57014", message: "detalle interno" });

    await expect(
      obtenerHistorialMembresia(conError.cliente, SOCIO_DETALLE.id),
    ).resolves.toEqual({ ok: false });
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain("detalle interno");

    const conEventoInvalido = crearClienteHistorial([
      { ...EVENTO_MEMBRESIA, estado_nuevo: "pendiente" },
    ]);
    await expect(
      obtenerHistorialMembresia(conEventoInvalido.cliente, SOCIO_DETALLE.id),
    ).resolves.toEqual({ ok: false });

    const conActorInvalido = crearClienteHistorial([
      { ...EVENTO_MEMBRESIA, actor_tipo: "usuario" },
    ]);
    await expect(
      obtenerHistorialMembresia(conActorInvalido.cliente, SOCIO_DETALLE.id),
    ).resolves.toEqual({ ok: false });
  });

  it("interpreta un historial vacío o ausente como lista vacía", async () => {
    const vacio = crearClienteHistorial([]);
    await expect(
      obtenerHistorialMembresia(vacio.cliente, SOCIO_DETALLE.id),
    ).resolves.toEqual({ ok: true, eventos: [] });

    const nulo = crearClienteHistorial(null);
    await expect(
      obtenerHistorialMembresia(nulo.cliente, SOCIO_DETALLE.id),
    ).resolves.toEqual({ ok: true, eventos: [] });
  });
});
