import { describe, expect, it } from "vitest";
import {
  MAX_CUERPO_CONTENIDO,
  MAX_ENLACE_CONTENIDO,
  MAX_LUGAR_CONTENIDO,
  MAX_RESUMEN_CONTENIDO,
  MAX_TITULO_CONTENIDO,
  MENSAJES_CONTENIDO,
  actualizarContenidoSchema,
  contenidoInputSchema,
  convertirPublicadoHastaLocal,
  crearPayloadContenido,
  despublicarContenidoSchema,
  publicarContenidoSchema,
  type ContenidoInput,
} from "./contenido-schema";

const ID_VALIDO = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const BASE = {
  tipo: "noticia",
  titulo: "Noticia institucional",
  resumen: "Resumen de la noticia.",
  cuerpo: "Cuerpo completo de la noticia.",
};

function parsear(input: Record<string, unknown>) {
  return contenidoInputSchema.safeParse({
    ...BASE,
    fecha_evento: null,
    hora_evento: null,
    lugar: null,
    enlace_externo: null,
    ...input,
  });
}

describe("contenidoInputSchema", () => {
  it.each(["noticia", "novedad"] as const)(
    "acepta una %s válida sin campos específicos",
    (tipo) => {
      const resultado = parsear({ tipo });

      expect(resultado.success).toBe(true);
      if (resultado.success) {
        expect(resultado.data.tipo).toBe(tipo);
        expect(resultado.data.titulo).toBe(BASE.titulo);
      }
    },
  );

  it.each(["evento", "fiesta"] as const)(
    "acepta %s con fecha obligatoria y hora y lugar opcionales",
    (tipo) => {
      const resultado = parsear({
        tipo,
        fecha_evento: "2026-12-31",
        hora_evento: "21:30",
        lugar: "Sede del club",
      });

      expect(resultado.success).toBe(true);
      if (resultado.success) {
        expect(resultado.data.fecha_evento).toBe("2026-12-31");
        expect(resultado.data.hora_evento).toBe("21:30");
        expect(resultado.data.lugar).toBe("Sede del club");
      }
    },
  );

  it("acepta publicidad con enlace http o https", () => {
    const resultado = parsear({
      tipo: "publicidad",
      enlace_externo: "https://example.org/auspiciante",
    });

    expect(resultado.success).toBe(true);
  });

  it.each([
    ["tipo inexistente", { tipo: "video" }, "tipo", MENSAJES_CONTENIDO.tipoInvalido],
    ["título vacío", { titulo: "   " }, "titulo", MENSAJES_CONTENIDO.tituloObligatorio],
    ["resumen vacío", { resumen: "" }, "resumen", MENSAJES_CONTENIDO.resumenObligatorio],
    ["cuerpo vacío", { cuerpo: "\n " }, "cuerpo", MENSAJES_CONTENIDO.cuerpoObligatorio],
  ])("rechaza %s", (_caso, cambios, campo, mensaje) => {
    const resultado = parsear(cambios);

    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      const issue = resultado.error.issues.find((item) => item.path[0] === campo);
      expect(issue?.message).toBe(mensaje);
    }
  });

  it.each([
    ["titulo", "x".repeat(MAX_TITULO_CONTENIDO + 1), MENSAJES_CONTENIDO.tituloLargo],
    ["resumen", "x".repeat(MAX_RESUMEN_CONTENIDO + 1), MENSAJES_CONTENIDO.resumenLargo],
    ["cuerpo", "x".repeat(MAX_CUERPO_CONTENIDO + 1), MENSAJES_CONTENIDO.cuerpoLargo],
  ])("rechaza %s demasiado largo", (campo, valor, mensaje) => {
    const resultado = parsear({ [campo]: valor });

    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(resultado.error.issues[0]?.message).toBe(mensaje);
    }
  });

  it("rechaza un lugar demasiado largo en eventos", () => {
    const resultado = parsear({
      tipo: "evento",
      fecha_evento: "2026-12-31",
      lugar: "x".repeat(MAX_LUGAR_CONTENIDO + 1),
    });

    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(resultado.error.issues[0]?.message).toBe(MENSAJES_CONTENIDO.lugarLargo);
    }
  });

  it("rechaza enlaces externos demasiado largos o con esquemas inseguros", () => {
    const largo = parsear({
      tipo: "publicidad",
      enlace_externo: `https://example.org/${"x".repeat(MAX_ENLACE_CONTENIDO)}`,
    });
    expect(largo.success).toBe(false);
    if (!largo.success) {
      expect(largo.error.issues[0]?.message).toBe(MENSAJES_CONTENIDO.enlaceLargo);
    }

    for (const enlace of ["javascript:alert(1)", "ftp://example.org", "/portal", "example.org"]) {
      const resultado = parsear({ tipo: "publicidad", enlace_externo: enlace });
      expect(resultado.success, enlace).toBe(false);
      if (!resultado.success) {
        expect(resultado.error.issues.some((item) => item.path[0] === "enlace_externo")).toBe(true);
      }
    }
  });

  it.each(["evento", "fiesta"] as const)("exige fecha a %s", (tipo) => {
    const resultado = parsear({ tipo, fecha_evento: "" });

    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      const issue = resultado.error.issues.find((item) => item.path[0] === "fecha_evento");
      expect(issue?.message).toBe(MENSAJES_CONTENIDO.fechaEventoObligatoria);
    }
  });

  it("rechaza fechas de calendario inválidas y horas fuera de formato", () => {
    const fecha = parsear({ tipo: "evento", fecha_evento: "2026-02-30" });
    expect(fecha.success).toBe(false);
    if (!fecha.success) {
      const issue = fecha.error.issues.find((item) => item.path[0] === "fecha_evento");
      expect(issue?.message).toBe(MENSAJES_CONTENIDO.fechaEventoInvalida);
    }

    for (const hora of ["24:00", "9:00", "19:60", "19:30:00"]) {
      const resultado = parsear({ tipo: "evento", fecha_evento: "2026-12-31", hora_evento: hora });
      expect(resultado.success, hora).toBe(false);
      if (!resultado.success) {
        const issue = resultado.error.issues.find((item) => item.path[0] === "hora_evento");
        expect(issue?.message).toBe(MENSAJES_CONTENIDO.horaEventoInvalida);
      }
    }
  });

  it("rechaza campos de eventos en otros tipos y enlaces en no publicidades", () => {
    const conFecha = parsear({ tipo: "noticia", fecha_evento: "2026-12-31" });
    expect(conFecha.success).toBe(false);
    if (!conFecha.success) {
      expect(conFecha.error.issues[0]?.message).toBe(MENSAJES_CONTENIDO.fechaSoloEventos);
    }

    const conHora = parsear({ tipo: "novedad", hora_evento: "10:00" });
    expect(conHora.success).toBe(false);
    if (!conHora.success) {
      expect(conHora.error.issues[0]?.message).toBe(MENSAJES_CONTENIDO.horaSoloEventos);
    }

    const conLugar = parsear({ tipo: "publicidad", lugar: "Sede" });
    expect(conLugar.success).toBe(false);
    if (!conLugar.success) {
      expect(conLugar.error.issues[0]?.message).toBe(MENSAJES_CONTENIDO.lugarSoloEventos);
    }

    const enlaceEnEvento = parsear({
      tipo: "evento",
      fecha_evento: "2026-12-31",
      enlace_externo: "https://example.org",
    });
    expect(enlaceEnEvento.success).toBe(false);
    if (!enlaceEnEvento.success) {
      expect(enlaceEnEvento.error.issues[0]?.message).toBe(
        MENSAJES_CONTENIDO.enlaceSoloPublicidades,
      );
    }

    const enlaceEnNoticia = parsear({ enlace_externo: "https://example.org" });
    expect(enlaceEnNoticia.success).toBe(false);
    if (!enlaceEnNoticia.success) {
      expect(enlaceEnNoticia.error.issues[0]?.message).toBe(
        MENSAJES_CONTENIDO.enlaceSoloPublicidades,
      );
    }
  });

  it("rechaza campos desconocidos como estado o publicado_hasta al crear", () => {
    const conEstado = parsear({ estado: "publicado" });
    expect(conEstado.success).toBe(false);

    const conFinalizacion = parsear({ publicado_hasta: "2026-12-31T21:00" });
    expect(conFinalizacion.success).toBe(false);
  });

  it("normaliza espacios en los textos y permite saltos de línea en el cuerpo", () => {
    const resultado = parsear({
      titulo: "  Título con espacios  ",
      resumen: "  Resumen  ",
      cuerpo: "Línea uno\nLínea dos",
    });

    expect(resultado.success).toBe(true);
    if (resultado.success) {
      expect(resultado.data.titulo).toBe("Título con espacios");
      expect(resultado.data.resumen).toBe("Resumen");
      expect(resultado.data.cuerpo).toBe("Línea uno\nLínea dos");
    }
  });
});

describe("actualizarContenidoSchema y publicación", () => {
  const BASE_ACTUALIZACION = {
    id: ID_VALIDO,
    ...BASE,
    fecha_evento: null,
    hora_evento: null,
    lugar: null,
    enlace_externo: null,
  };

  it("acepta una actualización válida con o sin fecha de finalización", () => {
    expect(actualizarContenidoSchema.safeParse(BASE_ACTUALIZACION).success).toBe(true);

    const conFinalizacion = actualizarContenidoSchema.safeParse({
      ...BASE_ACTUALIZACION,
      publicado_hasta: "2026-12-31T21:00",
    });
    expect(conFinalizacion.success).toBe(true);
  });

  it("rechaza id inválido, fecha de finalización inválida y campos desconocidos", () => {
    const idInvalido = actualizarContenidoSchema.safeParse({ ...BASE_ACTUALIZACION, id: "123" });
    expect(idInvalido.success).toBe(false);
    if (!idInvalido.success) {
      expect(idInvalido.error.issues[0]?.path[0]).toBe("id");
    }

    const fechaInvalida = actualizarContenidoSchema.safeParse({
      ...BASE_ACTUALIZACION,
      publicado_hasta: "31/12/2026 21:00",
    });
    expect(fechaInvalida.success).toBe(false);
    if (!fechaInvalida.success) {
      expect(fechaInvalida.error.issues[0]?.message).toBe(MENSAJES_CONTENIDO.finalizacionInvalida);
    }

    const estadoExtra = actualizarContenidoSchema.safeParse({
      ...BASE_ACTUALIZACION,
      estado: "publicado",
    });
    expect(estadoExtra.success).toBe(false);
  });

  it("valida publicar con fecha opcional y despublicar por id", () => {
    expect(publicarContenidoSchema.safeParse({ id: ID_VALIDO }).success).toBe(true);
    expect(
      publicarContenidoSchema.safeParse({ id: ID_VALIDO, publicado_hasta: "2026-12-31T21:00" })
        .success,
    ).toBe(true);
    expect(
      publicarContenidoSchema.safeParse({ id: ID_VALIDO, publicado_hasta: "no-es-fecha" }).success,
    ).toBe(false);
    expect(despublicarContenidoSchema.safeParse({ id: ID_VALIDO }).success).toBe(true);
    expect(despublicarContenidoSchema.safeParse({ id: "x" }).success).toBe(false);
  });
});

describe("crearPayloadContenido", () => {
  it("envía solo los campos del tipo y convierte opcionales vacíos a null", () => {
    const noticia: ContenidoInput = contenidoInputSchema.parse({
      tipo: "noticia",
      titulo: "Título",
      resumen: "Resumen",
      cuerpo: "Cuerpo",
      fecha_evento: "",
      hora_evento: "",
      lugar: "",
      enlace_externo: "",
    });

    expect(crearPayloadContenido(noticia)).toEqual({
      tipo: "noticia",
      titulo: "Título",
      resumen: "Resumen",
      cuerpo: "Cuerpo",
      fecha_evento: null,
      hora_evento: null,
      lugar: null,
      enlace_externo: null,
    });
  });

  it("conserva los campos de eventos y publicidades que corresponden", () => {
    const fiesta = contenidoInputSchema.parse({
      tipo: "fiesta",
      titulo: "Fiesta",
      resumen: "Resumen",
      cuerpo: "Cuerpo",
      fecha_evento: "2026-12-31",
      hora_evento: "21:00",
      lugar: "Salón",
      enlace_externo: null,
    });
    expect(crearPayloadContenido(fiesta)).toMatchObject({
      tipo: "fiesta",
      fecha_evento: "2026-12-31",
      hora_evento: "21:00",
      lugar: "Salón",
      enlace_externo: null,
    });

    const publicidad = contenidoInputSchema.parse({
      tipo: "publicidad",
      titulo: "Auspiciante",
      resumen: "Resumen",
      cuerpo: "Cuerpo",
      fecha_evento: null,
      hora_evento: null,
      lugar: null,
      enlace_externo: "https://example.org",
    });
    expect(crearPayloadContenido(publicidad)).toMatchObject({
      tipo: "publicidad",
      enlace_externo: "https://example.org",
      fecha_evento: null,
      hora_evento: null,
      lugar: null,
    });
  });
});

describe("convertirPublicadoHastaLocal", () => {
  it("convierte la hora local del club a UTC", () => {
    expect(convertirPublicadoHastaLocal("2026-12-31T21:00")).toBe("2027-01-01T00:00:00.000Z");
  });

  it("devuelve null si el valor está vacío o es inválido", () => {
    expect(convertirPublicadoHastaLocal(undefined)).toBeNull();
    expect(convertirPublicadoHastaLocal("")).toBeNull();
    expect(convertirPublicadoHastaLocal("   ")).toBeNull();
    expect(convertirPublicadoHastaLocal("2026-02-30T10:00")).toBeNull();
  });
});
