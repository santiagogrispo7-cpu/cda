import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearClienteFalso } from "@/test/supabase-fake";
import { COLUMNAS_EVENTO_CONTENIDO_ADMIN, COLUMNAS_PUBLICACION_ADMIN } from "@/types/contenido";
import {
  ESTADOS_FILTRO_CONTENIDO,
  MAX_EVENTOS_CONTENIDO_ADMIN,
  MAX_PUBLICACIONES_ADMIN,
  MENSAJE_ERROR_CARGA_CONTENIDO,
  MENSAJE_ERROR_HISTORIAL_CONTENIDO,
  SECCION_POR_TIPO,
  TIPOS_POR_SECCION,
  construirUrlContenido,
  formatearDetalleEventoContenido,
  interpretarFiltrosContenido,
  listarHistorialContenidoAdmin,
  listarPublicacionesAdmin,
} from "./admin-contenido";

const PUBLICACION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ACTOR_ID = "10000000-0000-4000-8000-000000000001";

const PUBLICACION = {
  id: PUBLICACION_ID,
  tipo: "evento",
  titulo: "Evento de prueba",
  resumen: "Resumen del evento.",
  cuerpo: "Cuerpo del evento.",
  estado: "publicado",
  publicado_en: "2026-12-20T12:00:00.000Z",
  publicado_hasta: null,
  fecha_evento: "2026-12-31",
  hora_evento: "19:30:00",
  lugar: "Sede del club",
  enlace_externo: null,
  creado_por: ACTOR_ID,
  creado_en: "2026-12-20T12:00:00.000Z",
  actualizado_por: ACTOR_ID,
  actualizado_en: "2026-12-20T12:30:00.000Z",
};

const EVENTO = {
  id: 12,
  publicacion_id: PUBLICACION_ID,
  accion: "editado",
  actor_user_id: ACTOR_ID,
  detalle: { tipo: "evento", campos: ["titulo", "lugar"] },
  creado_en: "2026-12-20T12:30:00.000Z",
};

describe("filtros y URLs de contenido", () => {
  it("mapea secciones a tipos y expone la relación inversa", () => {
    expect(TIPOS_POR_SECCION).toEqual({
      noticias: "noticia",
      eventos: "evento",
      fiestas: "fiesta",
      publicidades: "publicidad",
      novedades: "novedad",
    });
    expect(SECCION_POR_TIPO).toEqual({
      noticia: "noticias",
      evento: "eventos",
      fiesta: "fiestas",
      publicidad: "publicidades",
      novedad: "novedades",
    });
    expect(ESTADOS_FILTRO_CONTENIDO).toEqual(["todos", "borrador", "publicado"]);
  });

  it("interpreta filtros válidos, primer valor de arreglo y valores inválidos", () => {
    expect(interpretarFiltrosContenido()).toEqual({
      seccion: "noticias",
      tipo: "noticia",
      estado: null,
    });

    expect(
      interpretarFiltrosContenido({
        section: ["fiestas", "eventos"],
        estado: ["borrador", "publicado"],
      }),
    ).toEqual({ seccion: "fiestas", tipo: "fiesta", estado: "borrador" });

    expect(interpretarFiltrosContenido({ section: "multimedia", estado: "archivado" })).toEqual({
      seccion: "noticias",
      tipo: "noticia",
      estado: null,
    });
  });

  it("construye URLs conservando sección y estado opcional", () => {
    expect(construirUrlContenido({ seccion: "noticias", estado: null })).toBe(
      "/admin/contenido?section=noticias",
    );
    expect(construirUrlContenido({ seccion: "publicidades", estado: "publicado" })).toBe(
      "/admin/contenido?section=publicidades&estado=publicado",
    );
  });
});

describe("listarPublicacionesAdmin", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("consulta con columnas explícitas, tipo, orden y límite, y normaliza la hora", async () => {
    const cliente = crearClienteFalso({
      tablas: { contenido_publicaciones: [{ data: [PUBLICACION], error: null }] },
    });

    const resultado = await listarPublicacionesAdmin(cliente.supabase, {
      seccion: "eventos",
      tipo: "evento",
      estado: null,
    });

    expect(resultado).toEqual({
      ok: true,
      publicaciones: [{ ...PUBLICACION, hora_evento: "19:30" }],
    });
    expect(cliente.from).toHaveBeenCalledWith("contenido_publicaciones");
    const consulta = cliente.consultas.contenido_publicaciones[0];
    expect(consulta.select).toHaveBeenCalledWith(COLUMNAS_PUBLICACION_ADMIN);
    expect(consulta.eq).toHaveBeenCalledTimes(1);
    expect(consulta.eq).toHaveBeenCalledWith("tipo", "evento");
    expect(consulta.order).toHaveBeenNthCalledWith(1, "actualizado_en", { ascending: false });
    expect(consulta.order).toHaveBeenNthCalledWith(2, "id", { ascending: false });
    expect(consulta.limit).toHaveBeenCalledWith(MAX_PUBLICACIONES_ADMIN);
  });

  it("filtra por estado cuando está presente", async () => {
    const cliente = crearClienteFalso({
      tablas: { contenido_publicaciones: [{ data: [], error: null }] },
    });

    const resultado = await listarPublicacionesAdmin(cliente.supabase, {
      seccion: "eventos",
      tipo: "evento",
      estado: "borrador",
    });

    expect(resultado).toEqual({ ok: true, publicaciones: [] });
    const consulta = cliente.consultas.contenido_publicaciones[0];
    expect(consulta.eq).toHaveBeenCalledWith("tipo", "evento");
    expect(consulta.eq).toHaveBeenCalledWith("estado", "borrador");
  });

  it("devuelve error seguro y registra solo el código ante un error de Supabase", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        contenido_publicaciones: [
          { data: null, error: { code: "42501", message: "detalle interno con token secreto" } },
        ],
      },
    });
    const resultado = await listarPublicacionesAdmin(cliente.supabase, {
      seccion: "noticias",
      tipo: "noticia",
      estado: null,
    });

    expect(resultado).toEqual({ ok: false, error: MENSAJE_ERROR_CARGA_CONTENIDO });
    expect(consoleErrorSpy).toHaveBeenCalledWith("Error al listar publicaciones de contenido.", {
      code: "42501",
    });
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });

  it("devuelve error seguro si la consulta lanza una excepción", async () => {
    const cliente = crearClienteFalso({});

    const resultado = await listarPublicacionesAdmin(cliente.supabase, {
      seccion: "noticias",
      tipo: "noticia",
      estado: null,
    });

    expect(resultado).toEqual({ ok: false, error: MENSAJE_ERROR_CARGA_CONTENIDO });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error inesperado al listar publicaciones de contenido.",
    );
  });

  it("rechaza respuestas con formato inesperado", async () => {
    const cliente = crearClienteFalso({
      tablas: {
        contenido_publicaciones: [{ data: [{ ...PUBLICACION, id: "no-es-uuid" }], error: null }],
      },
    });

    const resultado = await listarPublicacionesAdmin(cliente.supabase, {
      seccion: "eventos",
      tipo: "evento",
      estado: null,
    });

    expect(resultado).toEqual({ ok: false, error: MENSAJE_ERROR_CARGA_CONTENIDO });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "El listado de contenido devolvió un formato inesperado.",
    );
  });
});

describe("listarHistorialContenidoAdmin", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("no consulta si no hay publicaciones", async () => {
    const cliente = crearClienteFalso({});

    const resultado = await listarHistorialContenidoAdmin(cliente.supabase, []);

    expect(resultado).toEqual({ ok: true, historial: {} });
    expect(cliente.from).not.toHaveBeenCalled();
  });

  it("consulta las columnas de auditoría y agrupa los eventos por publicación", async () => {
    const otraPublicacion = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const cliente = crearClienteFalso({
      tablas: {
        contenido_eventos: [
          {
            data: [
              EVENTO,
              { ...EVENTO, id: "13", publicacion_id: otraPublicacion, accion: "creado" },
              { ...EVENTO, id: 14, accion: "publicado" },
            ],
            error: null,
          },
        ],
      },
    });

    const resultado = await listarHistorialContenidoAdmin(cliente.supabase, [
      PUBLICACION_ID,
      otraPublicacion,
    ]);

    expect(resultado).toEqual({
      ok: true,
      historial: {
        [PUBLICACION_ID]: [
          { ...EVENTO, id: "12" },
          { ...EVENTO, id: "14", accion: "publicado" },
        ],
        [otraPublicacion]: [
          { ...EVENTO, id: "13", publicacion_id: otraPublicacion, accion: "creado" },
        ],
      },
    });
    const consulta = cliente.consultas.contenido_eventos[0];
    expect(cliente.from).toHaveBeenCalledWith("contenido_eventos");
    expect(consulta.select).toHaveBeenCalledWith(COLUMNAS_EVENTO_CONTENIDO_ADMIN);
    expect(consulta.in).toHaveBeenCalledWith("publicacion_id", [PUBLICACION_ID, otraPublicacion]);
    expect(consulta.order).toHaveBeenNthCalledWith(1, "creado_en", { ascending: false });
    expect(consulta.order).toHaveBeenNthCalledWith(2, "id", { ascending: false });
    expect(consulta.limit).toHaveBeenCalledWith(MAX_EVENTOS_CONTENIDO_ADMIN);
  });

  it("devuelve error seguro ante error, excepción o formato inválido", async () => {
    const conError = crearClienteFalso({
      tablas: {
        contenido_eventos: [{ data: null, error: { code: "XX000", message: "detalle secreto" } }],
      },
    });
    expect(await listarHistorialContenidoAdmin(conError.supabase, [PUBLICACION_ID])).toEqual({
      ok: false,
      error: MENSAJE_ERROR_HISTORIAL_CONTENIDO,
    });
    expect(consoleErrorSpy).toHaveBeenCalledWith("Error al listar el historial de contenido.", {
      code: "XX000",
    });

    const sinTabla = crearClienteFalso({});
    expect(await listarHistorialContenidoAdmin(sinTabla.supabase, [PUBLICACION_ID])).toEqual({
      ok: false,
      error: MENSAJE_ERROR_HISTORIAL_CONTENIDO,
    });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error inesperado al listar el historial de contenido.",
    );

    const formatoInvalido = crearClienteFalso({
      tablas: {
        contenido_eventos: [{ data: [{ ...EVENTO, accion: "eliminado" }], error: null }],
      },
    });
    expect(await listarHistorialContenidoAdmin(formatoInvalido.supabase, [PUBLICACION_ID])).toEqual(
      { ok: false, error: MENSAJE_ERROR_HISTORIAL_CONTENIDO },
    );
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "El historial de contenido devolvió un formato inesperado.",
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("detalle secreto");
  });
});

describe("formatearDetalleEventoContenido", () => {
  it("muestra campos, tipo y finalización con etiquetas legibles", () => {
    expect(
      formatearDetalleEventoContenido({
        id: "1",
        publicacion_id: PUBLICACION_ID,
        accion: "publicado",
        actor_user_id: ACTOR_ID,
        detalle: {
          tipo: "fiesta",
          campos: ["titulo", "desconocido"],
          publicado_hasta: "2026-12-31T21:00:00.000Z",
        },
        creado_en: "2026-12-20T12:30:00.000Z",
      }),
    ).toBe("Campos: Título, desconocido · Tipo: Fiesta · Incluye fecha de finalización");
  });

  it("omite valores desconocidos o vacíos y devuelve null si no hay detalle", () => {
    expect(
      formatearDetalleEventoContenido({
        id: "1",
        publicacion_id: PUBLICACION_ID,
        accion: "creado",
        actor_user_id: ACTOR_ID,
        detalle: { tipo: "video", campos: [], publicado_hasta: null },
        creado_en: "2026-12-20T12:30:00.000Z",
      }),
    ).toBeNull();
  });
});
