import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import type { PublicacionPublicaFila } from "@/types/contenido";
import {
  agruparPublicacionesPublicas,
  CONTENIDO_PUBLICO_VACIO,
  obtenerContenidoPublico,
  obtenerEnlaceSeguro,
} from "./contenido-publico";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);

type ConsultaFalsa = {
  from: ReturnType<typeof vi.fn>;
  select: ReturnType<typeof vi.fn>;
  limit: ReturnType<typeof vi.fn>;
};

function simularConsulta(respuesta: { data: unknown; error: unknown }): ConsultaFalsa {
  const limit = vi.fn().mockResolvedValue(respuesta);
  const select = vi.fn().mockReturnValue({ limit });
  const from = vi.fn().mockReturnValue({ select });
  createClientMock.mockResolvedValue({ from } as never);
  return { from, select, limit };
}

const filaNoticiaVieja: PublicacionPublicaFila = {
  id: "11111111-1111-4111-8111-111111111111",
  tipo: "noticia",
  titulo: "Noticia anterior",
  resumen: "Resumen anterior.",
  cuerpo: "Cuerpo anterior.",
  publicado_en: "2026-12-20T12:00:00.000Z",
  fecha_evento: null,
  hora_evento: null,
  lugar: null,
  enlace_externo: null,
};

const filaNoticiaNueva: PublicacionPublicaFila = {
  ...filaNoticiaVieja,
  id: "22222222-2222-4222-8222-222222222222",
  titulo: "Noticia reciente",
  publicado_en: "2026-12-28T12:00:00.000Z",
};

const filaEvento: PublicacionPublicaFila = {
  id: "33333333-3333-4333-8333-333333333333",
  tipo: "evento",
  titulo: "Evento de diciembre",
  resumen: "Resumen del evento.",
  cuerpo: "Cuerpo del evento.",
  publicado_en: "2026-12-21T12:00:00.000Z",
  fecha_evento: "2026-12-30",
  hora_evento: "19:30:00",
  lugar: "Sede del club",
  enlace_externo: null,
};

const filaFiesta: PublicacionPublicaFila = {
  ...filaEvento,
  id: "44444444-4444-4444-8444-444444444444",
  tipo: "fiesta",
  titulo: "Fiesta de fin de año",
  fecha_evento: "2026-12-31",
  hora_evento: "21:00:00",
};

const filaNovedad: PublicacionPublicaFila = {
  ...filaNoticiaVieja,
  id: "55555555-5555-4555-8555-555555555555",
  tipo: "novedad",
  titulo: "Novedad breve",
  publicado_en: "2026-12-27T12:00:00.000Z",
  cuerpo: "Detalle de la novedad.",
};

const filaPublicidad: PublicacionPublicaFila = {
  ...filaNoticiaVieja,
  id: "66666666-6666-4666-8666-666666666666",
  tipo: "publicidad",
  titulo: "Auspiciante",
  resumen: "Resumen de la publicidad.",
  cuerpo: "Cuerpo de la publicidad.",
  publicado_en: "2026-12-26T12:00:00.000Z",
  enlace_externo: "https://example.org/auspiciante",
};

describe("obtenerContenidoPublico", () => {
  beforeEach(() => {
    createClientMock.mockReset();
  });

  it("consulta la vista pública con columnas explícitas y agrupa publicaciones vigentes", async () => {
    const consulta = simularConsulta({
      data: [
        filaNoticiaVieja,
        filaEvento,
        filaFiesta,
        filaNoticiaNueva,
        filaNovedad,
        filaPublicidad,
      ],
      error: null,
    });

    const resultado = await obtenerContenidoPublico();

    expect(consulta.from).toHaveBeenCalledWith("contenido_publico");
    expect(consulta.select).toHaveBeenCalledWith(
      "id,tipo,titulo,resumen,cuerpo,publicado_en,fecha_evento,hora_evento,lugar,enlace_externo",
    );
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;

    const { contenido } = resultado;
    expect(contenido.noticias.map((noticia) => noticia.titulo)).toEqual([
      "Noticia reciente",
      "Noticia anterior",
    ]);
    expect(contenido.eventos).toEqual([
      {
        id: filaEvento.id,
        titulo: "Evento de diciembre",
        resumen: "Resumen del evento.",
        cuerpo: "Cuerpo del evento.",
        fecha: "2026-12-30",
        hora: "19:30",
        lugar: "Sede del club",
      },
    ]);
    expect(contenido.fiestas).toHaveLength(1);
    expect(contenido.fiestas[0].titulo).toBe("Fiesta de fin de año");
    expect(contenido.fiestas[0].fecha).toBe("2026-12-31");
    expect(contenido.fiestas[0].hora).toBe("21:00");
    expect(contenido.novedades.map((novedad) => novedad.titulo)).toEqual(["Novedad breve"]);
    expect(contenido.publicidades).toEqual([
      {
        id: filaPublicidad.id,
        titulo: "Auspiciante",
        resumen: "Resumen de la publicidad.",
        cuerpo: "Cuerpo de la publicidad.",
        fecha: "2026-12-26T12:00:00.000Z",
        enlace: "https://example.org/auspiciante",
      },
    ]);
  });

  it("devuelve colecciones vacías cuando la vista no tiene publicaciones", async () => {
    simularConsulta({ data: [], error: null });

    const resultado = await obtenerContenidoPublico();

    expect(resultado).toEqual({ ok: true, contenido: CONTENIDO_PUBLICO_VACIO });
  });

  it("devuelve un resultado fallido y registra solo el código ante un error de Supabase", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    simularConsulta({
      data: null,
      error: { code: "42501", message: "detalle interno con token secreto" },
    });

    try {
      const resultado = await obtenerContenidoPublico();

      expect(resultado).toEqual({ ok: false });
      expect(JSON.stringify(consoleError.mock.calls)).not.toContain("token secreto");
      expect(consoleError).toHaveBeenCalledWith("Error al cargar el contenido público.", {
        code: "42501",
      });
    } finally {
      consoleError.mockRestore();
    }
  });

  it("rechaza respuestas con un formato inesperado", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    simularConsulta({
      data: [{ ...filaNoticiaVieja, id: "no-es-uuid" }],
      error: null,
    });

    try {
      const resultado = await obtenerContenidoPublico();

      expect(resultado).toEqual({ ok: false });
      expect(consoleError).toHaveBeenCalledWith(
        "El contenido público devolvió un formato inesperado.",
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it("devuelve un resultado fallido si el cliente de Supabase no se puede crear", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    createClientMock.mockRejectedValue(new Error("sin variables de entorno"));

    try {
      const resultado = await obtenerContenidoPublico();

      expect(resultado).toEqual({ ok: false });
      expect(JSON.stringify(consoleError.mock.calls)).not.toContain("sin variables");
    } finally {
      consoleError.mockRestore();
    }
  });
});

describe("agruparPublicacionesPublicas", () => {
  it("ordena las actividades por fecha y hora y deja las sin hora al final", () => {
    const contenido = agruparPublicacionesPublicas([
      {
        ...filaEvento,
        id: "33333333-3333-4333-8333-333333333334",
        fecha_evento: "2026-12-30",
        hora_evento: null,
      },
      filaEvento,
      { ...filaFiesta, fecha_evento: "2026-12-29", hora_evento: "20:00:00" },
    ]);

    expect(contenido.eventos.map((evento) => [evento.fecha, evento.hora])).toEqual([
      ["2026-12-30", "19:30"],
      ["2026-12-30", null],
    ]);
    expect(contenido.fiestas.map((fiesta) => fiesta.fecha)).toEqual(["2026-12-29"]);
  });
});

describe("obtenerEnlaceSeguro", () => {
  it.each([
    ["https://example.org/auspiciante", "https://example.org/auspiciante"],
    ["http://example.org", "http://example.org/"],
    ["  https://example.org/noticia?ref=club  ", "https://example.org/noticia?ref=club"],
  ])("acepta el enlace externo %s", (entrada, esperado) => {
    expect(obtenerEnlaceSeguro(entrada)).toBe(esperado);
  });

  it.each([
    null,
    undefined,
    "",
    "   ",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "ftp://example.org/archivo",
    "/portal/perfil",
    "no-es-una-url",
  ])("descarta el valor inseguro o inválido %s", (entrada) => {
    expect(obtenerEnlaceSeguro(entrada)).toBeNull();
  });
});
