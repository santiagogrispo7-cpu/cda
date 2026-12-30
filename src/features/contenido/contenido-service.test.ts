import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import {
  MENSAJES_CONTENIDO,
  MENSAJE_ERROR_GENERAL_CONTENIDO,
  type ActualizarContenidoInput,
  type ContenidoInput,
} from "./contenido-schema";
import {
  actualizarContenido,
  crearContenido,
  despublicarContenido,
  publicarContenido,
} from "./contenido-service";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);
const ADMIN_ID = "10000000-0000-4000-8000-000000000001";
const PUBLICACION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

type RpcRespuesta = { data: unknown; error: unknown };

type MockOptions = {
  role?: string | null;
  claims?: unknown;
  claimsError?: unknown;
  bloqueoData?: unknown;
  bloqueoError?: unknown;
  bloqueoRejects?: boolean;
  businessRpc?: (
    nombre: string,
    args?: Record<string, unknown>,
  ) => RpcRespuesta | Promise<RpcRespuesta>;
};

function mockSupabase(options: MockOptions = {}) {
  const role = options.role === undefined ? "admin_contenido" : options.role;
  const getClaims = vi.fn().mockResolvedValue(
    options.claimsError
      ? { data: null, error: options.claimsError }
      : {
          data: {
            claims:
              options.claims !== undefined
                ? options.claims
                : {
                    sub: ADMIN_ID,
                    amr: [{ method: "password" }],
                    app_metadata: role === null ? {} : { role },
                  },
          },
          error: null,
        },
  );

  const rpc = vi.fn().mockImplementation(async (nombre: string, args?: Record<string, unknown>) => {
    if (nombre === "acceso_administrativo_bloqueado") {
      if (options.bloqueoRejects) throw new Error("fallo con token secreto");
      if (options.bloqueoError !== undefined) {
        return { data: null, error: options.bloqueoError };
      }
      return {
        data: options.bloqueoData === undefined ? false : options.bloqueoData,
        error: null,
      };
    }

    if (options.businessRpc) return options.businessRpc(nombre, args);
    return { data: null, error: { message: "RPC no configurada" } };
  });

  createClientMock.mockResolvedValue({ auth: { getClaims }, rpc } as never);
  return { rpc, getClaims };
}

const PUBLICACION = {
  id: PUBLICACION_ID,
  tipo: "noticia",
  titulo: "Título de prueba",
  resumen: "Resumen de prueba.",
  cuerpo: "Cuerpo de prueba.",
  estado: "borrador",
  publicado_en: null,
  publicado_hasta: null,
  fecha_evento: null,
  hora_evento: null,
  lugar: null,
  enlace_externo: null,
  creado_por: ADMIN_ID,
  creado_en: "2026-12-29T12:00:00.000Z",
  actualizado_por: ADMIN_ID,
  actualizado_en: "2026-12-29T12:00:00.000Z",
};

const INPUT_NEWS: ContenidoInput = {
  tipo: "noticia",
  titulo: "Título de prueba",
  resumen: "Resumen de prueba.",
  cuerpo: "Cuerpo de prueba.",
  fecha_evento: null,
  hora_evento: null,
  lugar: null,
  enlace_externo: null,
};

const INPUT_UPDATE: ActualizarContenidoInput = {
  id: PUBLICACION_ID,
  ...INPUT_NEWS,
};

function inputPublicadaConFecha(): ActualizarContenidoInput {
  return {
    ...INPUT_UPDATE,
    publicado_hasta: "2026-12-31T21:00",
  };
}

describe("contenido-service", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("rechaza datos inválidos sin consultar autorización ni Supabase", async () => {
    const resultado = await crearContenido({ tipo: "noticia", titulo: "" });

    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.error).toBe(MENSAJES_CONTENIDO.tituloObligatorio);
      expect(resultado.fieldErrors?.titulo).toBe(MENSAJES_CONTENIDO.tituloObligatorio);
    }
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it.each(["admin_socios", "socio", null] as const)(
    "deniega la gestión a un usuario con rol %s",
    async (role) => {
      const { rpc } = mockSupabase({ role });

      const resultado = await crearContenido(INPUT_NEWS);

      expect(resultado).toEqual({ ok: false, error: "No autorizado." });
      expect(rpc).not.toHaveBeenCalledWith("crear_contenido", expect.anything());
    },
  );

  it("deniega una sesión de recuperación aunque tenga rol admin_general", async () => {
    const { rpc } = mockSupabase({
      claims: {
        sub: ADMIN_ID,
        amr: [{ method: "recovery" }],
        app_metadata: { role: "admin_general" },
      },
    });

    const resultado = await crearContenido(INPUT_NEWS);

    expect(resultado).toEqual({ ok: false, error: "No autorizado." });
    expect(rpc).not.toHaveBeenCalledWith("crear_contenido", expect.anything());
  });

  it("deniega un administrador bloqueado", async () => {
    const { rpc } = mockSupabase({ role: "admin_general", bloqueoData: true });

    const resultado = await crearContenido(INPUT_NEWS);

    expect(resultado).toEqual({ ok: false, error: "No autorizado." });
    expect(rpc).not.toHaveBeenCalledWith("crear_contenido", expect.anything());
  });

  it("deniega fail-closed si falla la verificación de bloqueo", async () => {
    const { rpc } = mockSupabase({ bloqueoRejects: true });

    const resultado = await crearContenido(INPUT_NEWS);

    expect(resultado).toEqual({ ok: false, error: "No autorizado." });
    expect(rpc).not.toHaveBeenCalledWith("crear_contenido", expect.anything());
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });

  it.each(["admin_general", "admin_contenido"] as const)(
    "permite crear contenido a %s y envía el payload esperado",
    async (role) => {
      const { rpc } = mockSupabase({
        role,
        businessRpc: (nombre, args) => {
          expect(nombre).toBe("crear_contenido");
          expect(args).toEqual({ p_datos: { ...INPUT_NEWS } });
          return { data: PUBLICACION, error: null };
        },
      });

      const resultado = await crearContenido(INPUT_NEWS);

      expect(resultado).toEqual({ ok: true, data: PUBLICACION });
      expect(rpc).toHaveBeenCalledWith("crear_contenido", { p_datos: { ...INPUT_NEWS } });
      expect(rpc).not.toHaveBeenCalledWith("publicar_contenido", expect.anything());
    },
  );

  it("traduce errores controlados de la RPC y oculta detalles internos", async () => {
    mockSupabase({
      businessRpc: () => ({
        data: null,
        error: { message: "El título es obligatorio para la publicación" },
      }),
    });

    const controlado = await crearContenido(INPUT_NEWS);
    expect(controlado).toEqual({
      ok: false,
      error: MENSAJES_CONTENIDO.tituloObligatorio,
      fieldErrors: { titulo: MENSAJES_CONTENIDO.tituloObligatorio },
    });

    mockSupabase({
      businessRpc: () => ({
        data: null,
        error: { code: "XX000", message: "permission denied for table secreto" },
      }),
    });

    const desconocido = await crearContenido(INPUT_NEWS);
    expect(desconocido).toEqual({ ok: false, error: MENSAJE_ERROR_GENERAL_CONTENIDO });
  });

  it("devuelve un error seguro si la RPC lanza una excepción", async () => {
    mockSupabase({
      businessRpc: () => {
        throw new Error("fallo interno con token secreto");
      },
    });

    const resultado = await crearContenido(INPUT_NEWS);

    expect(resultado).toEqual({ ok: false, error: MENSAJE_ERROR_GENERAL_CONTENIDO });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "Error inesperado al crear una publicación de contenido.",
    );
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });

  it("rechaza una respuesta RPC con formato inesperado", async () => {
    mockSupabase({
      businessRpc: () => ({ data: { ...PUBLICACION, id: "no-es-uuid" }, error: null }),
    });

    const resultado = await crearContenido(INPUT_NEWS);

    expect(resultado).toEqual({ ok: false, error: MENSAJE_ERROR_GENERAL_CONTENIDO });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "La operación de contenido devolvió un resultado inesperado.",
    );
  });

  describe("actualizarContenido", () => {
    it("valida el id y la fecha de finalización antes de autorizar", async () => {
      const idInvalido = await actualizarContenido({ ...INPUT_UPDATE, id: "x" });
      expect(idInvalido.ok).toBe(false);
      if (!idInvalido.ok) {
        expect(idInvalido.fieldErrors?.id).toBeDefined();
      }

      const fechaInvalida = await actualizarContenido({
        ...INPUT_UPDATE,
        publicado_hasta: "fecha-mala",
      });
      expect(fechaInvalida.ok).toBe(false);
      if (!fechaInvalida.ok) {
        expect(fechaInvalida.fieldErrors?.publicado_hasta).toBe(
          MENSAJES_CONTENIDO.finalizacionInvalida,
        );
      }
      expect(createClientMock).not.toHaveBeenCalled();
    });

    it("envía p_id y p_datos con la fecha de finalización convertida a UTC", async () => {
      const { rpc } = mockSupabase({
        businessRpc: () => ({ data: PUBLICACION, error: null }),
      });

      const resultado = await actualizarContenido(inputPublicadaConFecha());

      expect(resultado).toEqual({ ok: true, data: PUBLICACION });
      expect(rpc).toHaveBeenCalledWith("actualizar_contenido", {
        p_id: PUBLICACION_ID,
        p_datos: {
          ...INPUT_NEWS,
          publicado_hasta: "2027-01-01T00:00:00.000Z",
        },
      });
    });

    it("omite publicado_hasta si no se envía", async () => {
      const { rpc } = mockSupabase({
        businessRpc: () => ({ data: PUBLICACION, error: null }),
      });

      await actualizarContenido(INPUT_UPDATE);

      const llamada = rpc.mock.calls.find(([nombre]) => nombre === "actualizar_contenido");
      expect(llamada).toBeDefined();
      const payload = (llamada?.[1] as { p_datos: Record<string, unknown> }).p_datos;
      expect(Object.prototype.hasOwnProperty.call(payload, "publicado_hasta")).toBe(false);
    });

    it("propaga errores de campo y de RPC de actualización", async () => {
      mockSupabase({
        businessRpc: () => ({
          data: null,
          error: { message: "La fecha de finalización debe ser posterior al momento actual" },
        }),
      });

      const fecha = await actualizarContenido(inputPublicadaConFecha());
      expect(fecha).toEqual({
        ok: false,
        error: "La fecha de finalización debe ser posterior al momento actual.",
        fieldErrors: {
          publicado_hasta: "La fecha de finalización debe ser posterior al momento actual.",
        },
      });

      mockSupabase({
        businessRpc: () => ({ data: null, error: { message: "La publicación no existe." } }),
      });

      const inexistente = await actualizarContenido(INPUT_UPDATE);
      expect(inexistente).toEqual({ ok: false, error: "La publicación no existe." });
    });

    it("maneja excepciones y respuestas inválidas", async () => {
      mockSupabase({
        businessRpc: () => {
          throw new Error("token secreto");
        },
      });
      expect(await actualizarContenido(INPUT_UPDATE)).toEqual({
        ok: false,
        error: MENSAJE_ERROR_GENERAL_CONTENIDO,
      });

      mockSupabase({ businessRpc: () => ({ data: null, error: null }) });
      expect(await actualizarContenido(INPUT_UPDATE)).toEqual({
        ok: false,
        error: MENSAJE_ERROR_GENERAL_CONTENIDO,
      });
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
    });
  });

  describe("publicarContenido", () => {
    it("rechaza id inválido sin autorizar", async () => {
      const resultado = await publicarContenido({ id: "x" });
      expect(resultado.ok).toBe(false);
      expect(createClientMock).not.toHaveBeenCalled();
    });

    it("publica sin fecha de finalización enviando null", async () => {
      const { rpc } = mockSupabase({
        businessRpc: () => ({ data: { ...PUBLICACION, estado: "publicado" }, error: null }),
      });

      const resultado = await publicarContenido({ id: PUBLICACION_ID });

      expect(resultado.ok).toBe(true);
      expect(rpc).toHaveBeenCalledWith("publicar_contenido", {
        p_id: PUBLICACION_ID,
        p_publicado_hasta: null,
      });
    });

    it("publica con fecha de finalización convertida a UTC", async () => {
      const { rpc } = mockSupabase({
        businessRpc: () => ({ data: { ...PUBLICACION, estado: "publicado" }, error: null }),
      });

      await publicarContenido({
        id: PUBLICACION_ID,
        publicado_hasta: "2026-12-31T21:00",
      });

      expect(rpc).toHaveBeenCalledWith("publicar_contenido", {
        p_id: PUBLICACION_ID,
        p_publicado_hasta: "2027-01-01T00:00:00.000Z",
      });
    });

    it("propaga errores de publicación y excepciones", async () => {
      mockSupabase({
        businessRpc: () => ({
          data: null,
          error: { message: "La publicación ya está publicada." },
        }),
      });
      expect(await publicarContenido({ id: PUBLICACION_ID })).toEqual({
        ok: false,
        error: "La publicación ya está publicada.",
      });

      mockSupabase({
        businessRpc: () => {
          throw new Error("token secreto");
        },
      });
      expect(await publicarContenido({ id: PUBLICACION_ID })).toEqual({
        ok: false,
        error: MENSAJE_ERROR_GENERAL_CONTENIDO,
      });
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
    });
  });

  describe("despublicarContenido", () => {
    it("despublica por id y reenvía la publicación devuelta", async () => {
      const { rpc } = mockSupabase({
        businessRpc: () => ({ data: PUBLICACION, error: null }),
      });

      const resultado = await despublicarContenido({ id: PUBLICACION_ID });

      expect(resultado).toEqual({ ok: true, data: PUBLICACION });
      expect(rpc).toHaveBeenCalledWith("despublicar_contenido", { p_id: PUBLICACION_ID });
    });

    it("propaga errores y excepciones de despublicación", async () => {
      mockSupabase({
        businessRpc: () => ({
          data: null,
          error: { message: "La publicación ya es un borrador." },
        }),
      });
      expect(await despublicarContenido({ id: PUBLICACION_ID })).toEqual({
        ok: false,
        error: "La publicación ya es un borrador.",
      });

      mockSupabase({
        businessRpc: () => {
          throw new Error("token secreto");
        },
      });
      expect(await despublicarContenido({ id: PUBLICACION_ID })).toEqual({
        ok: false,
        error: MENSAJE_ERROR_GENERAL_CONTENIDO,
      });
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
    });
  });
});
