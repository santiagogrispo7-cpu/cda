import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { requerirGestionContenido } from "@/lib/auth/require-admin";
import type { PublicacionAdmin } from "@/types/contenido";
import {
  actualizarContenidoAction,
  crearContenidoAction,
  despublicarContenidoAction,
  publicarContenidoAction,
} from "./contenido-actions";
import {
  actualizarContenido,
  crearContenido,
  despublicarContenido,
  publicarContenido,
} from "./contenido-service";

vi.mock("@/lib/auth/require-admin", () => ({
  requerirGestionContenido: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("./contenido-service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./contenido-service")>();
  return {
    ...actual,
    actualizarContenido: vi.fn(),
    crearContenido: vi.fn(),
    despublicarContenido: vi.fn(),
    publicarContenido: vi.fn(),
  };
});

const requerirMock = vi.mocked(requerirGestionContenido);
const revalidateMock = vi.mocked(revalidatePath);
const crearMock = vi.mocked(crearContenido);
const actualizarMock = vi.mocked(actualizarContenido);
const publicarMock = vi.mocked(publicarContenido);
const despublicarMock = vi.mocked(despublicarContenido);

const PUBLICACION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ADMIN_ID = "10000000-0000-4000-8000-000000000001";
const MENSAJE_GENERAL =
  "No se pudo completar la operación de contenido. Intentá nuevamente en unos minutos.";

const PUBLICACION: PublicacionAdmin = {
  id: PUBLICACION_ID,
  tipo: "noticia",
  titulo: "Título",
  resumen: "Resumen",
  cuerpo: "Cuerpo",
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

function crearFormData(campos: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [campo, valor] of Object.entries(campos)) {
    formData.set(campo, valor);
  }
  return formData;
}

const CAMPOS_BASE = {
  tipo: "noticia",
  titulo: "  Título  ",
  resumen: "  Resumen  ",
  cuerpo: "Cuerpo",
  fecha_evento: "",
  hora_evento: "",
  lugar: "",
  enlace_externo: "",
};

describe("contenido-actions", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    requerirMock.mockReset();
    revalidateMock.mockReset();
    crearMock.mockReset();
    actualizarMock.mockReset();
    publicarMock.mockReset();
    despublicarMock.mockReset();
    requerirMock.mockResolvedValue({ ok: true, supabase: {} as never, userId: ADMIN_ID });
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  describe("crearContenidoAction", () => {
    it("rechaza la operación si la autorización falla sin validar ni revalidar", async () => {
      requerirMock.mockResolvedValue({ ok: false, error: "No autorizado." });

      const resultado = await crearContenidoAction(crearFormData({}));

      expect(resultado).toEqual({ ok: false, message: "No autorizado." });
      expect(crearMock).not.toHaveBeenCalled();
      expect(revalidateMock).not.toHaveBeenCalled();
    });

    it("valida los campos antes de llamar al servicio", async () => {
      const resultado = await crearContenidoAction(
        crearFormData({ ...CAMPOS_BASE, titulo: "   ", cuerpo: "" }),
      );

      expect(resultado.ok).toBe(false);
      if (!resultado.ok) {
        expect(resultado.fieldErrors?.titulo).toBe("El título es obligatorio.");
        expect(resultado.fieldErrors?.cuerpo).toBe("El cuerpo es obligatorio.");
        expect(resultado.message).toBe("El título es obligatorio.");
      }
      expect(crearMock).not.toHaveBeenCalled();
      expect(revalidateMock).not.toHaveBeenCalled();
    });

    it("crea el borrador, revalida el panel y el inicio e informa el resultado", async () => {
      crearMock.mockResolvedValue({ ok: true, data: PUBLICACION });

      const resultado = await crearContenidoAction(crearFormData(CAMPOS_BASE));

      expect(crearMock).toHaveBeenCalledWith({
        tipo: "noticia",
        titulo: "Título",
        resumen: "Resumen",
        cuerpo: "Cuerpo",
        fecha_evento: "",
        hora_evento: "",
        lugar: "",
        enlace_externo: "",
      });
      expect(resultado).toEqual({
        ok: true,
        message: "Publicación creada como borrador.",
        publicacion: PUBLICACION,
      });
      expect(revalidateMock).toHaveBeenCalledWith("/admin/contenido");
      expect(revalidateMock).toHaveBeenCalledWith("/inicio");
    });

    it("propaga errores de campo del servicio sin revalidar", async () => {
      crearMock.mockResolvedValue({
        ok: false,
        error: "El título admite hasta 200 caracteres.",
        fieldErrors: { titulo: "El título admite hasta 200 caracteres." },
      });

      const resultado = await crearContenidoAction(crearFormData(CAMPOS_BASE));

      expect(resultado).toEqual({
        ok: false,
        message: "El título admite hasta 200 caracteres.",
        fieldErrors: { titulo: "El título admite hasta 200 caracteres." },
      });
      expect(revalidateMock).not.toHaveBeenCalled();
    });

    it("devuelve un mensaje genérico ante excepciones inesperadas", async () => {
      crearMock.mockRejectedValue(new Error("fallo con token secreto"));

      const resultado = await crearContenidoAction(crearFormData(CAMPOS_BASE));

      expect(resultado).toEqual({ ok: false, message: MENSAJE_GENERAL });
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        "Error inesperado al crear una publicación de contenido.",
      );
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
    });
  });

  describe("actualizarContenidoAction", () => {
    it("rechaza la operación sin autorización", async () => {
      requerirMock.mockResolvedValue({ ok: false, error: "No autorizado." });

      const resultado = await actualizarContenidoAction(
        crearFormData({ id: PUBLICACION_ID, ...CAMPOS_BASE }),
      );

      expect(resultado).toEqual({ ok: false, message: "No autorizado." });
      expect(actualizarMock).not.toHaveBeenCalled();
    });

    it("valida el id y envía los campos normalizados sin fecha de finalización si no está presente", async () => {
      actualizarMock.mockResolvedValue({ ok: true, data: PUBLICACION });

      const resultado = await actualizarContenidoAction(
        crearFormData({ id: PUBLICACION_ID, ...CAMPOS_BASE }),
      );

      expect(actualizarMock).toHaveBeenCalledWith({
        id: PUBLICACION_ID,
        tipo: "noticia",
        titulo: "Título",
        resumen: "Resumen",
        cuerpo: "Cuerpo",
        fecha_evento: "",
        hora_evento: "",
        lugar: "",
        enlace_externo: "",
      });
      const llamada = actualizarMock.mock.calls[0]?.[0];
      expect(llamada && Object.prototype.hasOwnProperty.call(llamada, "publicado_hasta")).toBe(
        false,
      );
      expect(resultado).toEqual({
        ok: true,
        message: "Cambios guardados.",
        publicacion: PUBLICACION,
      });
      expect(revalidateMock).toHaveBeenCalledWith("/admin/contenido");
      expect(revalidateMock).toHaveBeenCalledWith("/inicio");
    });

    it("incluye publicado_hasta cuando el formulario lo envía y rechaza fechas inválidas", async () => {
      actualizarMock.mockResolvedValue({ ok: true, data: PUBLICACION });

      await actualizarContenidoAction(
        crearFormData({
          id: PUBLICACION_ID,
          ...CAMPOS_BASE,
          publicado_hasta: "2026-12-31T21:00",
        }),
      );

      expect(actualizarMock).toHaveBeenCalledWith({
        id: PUBLICACION_ID,
        tipo: "noticia",
        titulo: "Título",
        resumen: "Resumen",
        cuerpo: "Cuerpo",
        fecha_evento: "",
        hora_evento: "",
        lugar: "",
        enlace_externo: "",
        publicado_hasta: "2026-12-31T21:00",
      });

      actualizarMock.mockReset();
      const invalida = await actualizarContenidoAction(
        crearFormData({
          id: PUBLICACION_ID,
          ...CAMPOS_BASE,
          publicado_hasta: "fecha-mala",
        }),
      );
      expect(invalida.ok).toBe(false);
      if (!invalida.ok) {
        expect(invalida.fieldErrors?.publicado_hasta).toBe(
          "La fecha de finalización no es válida.",
        );
      }
      expect(actualizarMock).not.toHaveBeenCalled();
    });

    it("propaga errores del servicio y excepciones", async () => {
      actualizarMock.mockResolvedValue({
        ok: false,
        error: "La publicación no existe.",
      });
      const errorServicio = await actualizarContenidoAction(
        crearFormData({ id: PUBLICACION_ID, ...CAMPOS_BASE }),
      );
      expect(errorServicio).toEqual({ ok: false, message: "La publicación no existe." });
      expect(revalidateMock).not.toHaveBeenCalled();

      actualizarMock.mockReset();
      actualizarMock.mockRejectedValue(new Error("fallo"));
      const excepcion = await actualizarContenidoAction(
        crearFormData({ id: PUBLICACION_ID, ...CAMPOS_BASE }),
      );
      expect(excepcion).toEqual({ ok: false, message: MENSAJE_GENERAL });
    });
  });

  describe("publicarContenidoAction", () => {
    it("rechaza la operación sin autorización o con id inválido", async () => {
      requerirMock.mockResolvedValueOnce({ ok: false, error: "No autorizado." });
      expect(await publicarContenidoAction(crearFormData({ id: PUBLICACION_ID }))).toEqual({
        ok: false,
        message: "No autorizado.",
      });
      expect(publicarMock).not.toHaveBeenCalled();

      requerirMock.mockResolvedValue({ ok: true, supabase: {} as never, userId: ADMIN_ID });
      const invalido = await publicarContenidoAction(crearFormData({ id: "no-es-uuid" }));
      expect(invalido.ok).toBe(false);
      if (!invalido.ok) {
        expect(invalido.fieldErrors?.id).toBeDefined();
      }
      expect(publicarMock).not.toHaveBeenCalled();
    });

    it("publica con o sin fecha de finalización y revalida las vistas", async () => {
      publicarMock.mockResolvedValue({
        ok: true,
        data: { ...PUBLICACION, estado: "publicado" },
      });

      const sinFecha = await publicarContenidoAction(crearFormData({ id: PUBLICACION_ID }));

      expect(publicarMock).toHaveBeenCalledWith({ id: PUBLICACION_ID });
      expect(sinFecha).toEqual({
        ok: true,
        message: "Publicación publicada. Ya está visible en el inicio.",
        publicacion: { ...PUBLICACION, estado: "publicado" },
      });
      expect(revalidateMock).toHaveBeenCalledWith("/admin/contenido");
      expect(revalidateMock).toHaveBeenCalledWith("/inicio");

      publicarMock.mockReset();
      publicarMock.mockResolvedValue({
        ok: true,
        data: { ...PUBLICACION, estado: "publicado" },
      });
      await publicarContenidoAction(
        crearFormData({ id: PUBLICACION_ID, publicado_hasta: "2026-12-31T21:00" }),
      );
      expect(publicarMock).toHaveBeenCalledWith({
        id: PUBLICACION_ID,
        publicado_hasta: "2026-12-31T21:00",
      });
    });

    it("propaga errores de campo del servicio, errores generales y excepciones", async () => {
      publicarMock.mockResolvedValue({
        ok: false,
        error: "La fecha de finalización debe ser posterior al momento actual.",
        fieldErrors: {
          publicado_hasta: "La fecha de finalización debe ser posterior al momento actual.",
        },
      });
      const fecha = await publicarContenidoAction(
        crearFormData({ id: PUBLICACION_ID, publicado_hasta: "2026-12-31T21:00" }),
      );
      expect(fecha).toEqual({
        ok: false,
        message: "La fecha de finalización debe ser posterior al momento actual.",
        fieldErrors: {
          publicado_hasta: "La fecha de finalización debe ser posterior al momento actual.",
        },
      });
      expect(revalidateMock).not.toHaveBeenCalled();

      publicarMock.mockReset();
      publicarMock.mockResolvedValue({ ok: false, error: "La publicación ya está publicada." });
      expect(await publicarContenidoAction(crearFormData({ id: PUBLICACION_ID }))).toEqual({
        ok: false,
        message: "La publicación ya está publicada.",
      });

      publicarMock.mockReset();
      publicarMock.mockRejectedValue(new Error("fallo"));
      expect(await publicarContenidoAction(crearFormData({ id: PUBLICACION_ID }))).toEqual({
        ok: false,
        message: MENSAJE_GENERAL,
      });
    });
  });

  describe("despublicarContenidoAction", () => {
    it("rechaza la operación sin autorización o con id inválido", async () => {
      requerirMock.mockResolvedValueOnce({ ok: false, error: "No autorizado." });
      expect(await despublicarContenidoAction(crearFormData({ id: PUBLICACION_ID }))).toEqual({
        ok: false,
        message: "No autorizado.",
      });
      expect(despublicarMock).not.toHaveBeenCalled();

      requerirMock.mockResolvedValue({ ok: true, supabase: {} as never, userId: ADMIN_ID });
      const invalido = await despublicarContenidoAction(crearFormData({ id: "" }));
      expect(invalido.ok).toBe(false);
      if (!invalido.ok) {
        expect(invalido.fieldErrors?.id).toBeDefined();
      }
      expect(despublicarMock).not.toHaveBeenCalled();
    });

    it("despublica, revalida e informa el resultado", async () => {
      despublicarMock.mockResolvedValue({ ok: true, data: PUBLICACION });

      const resultado = await despublicarContenidoAction(crearFormData({ id: PUBLICACION_ID }));

      expect(despublicarMock).toHaveBeenCalledWith({ id: PUBLICACION_ID });
      expect(resultado).toEqual({
        ok: true,
        message: "Publicación despublicada. Ahora es un borrador y no se muestra en el inicio.",
        publicacion: PUBLICACION,
      });
      expect(revalidateMock).toHaveBeenCalledWith("/admin/contenido");
      expect(revalidateMock).toHaveBeenCalledWith("/inicio");
    });

    it("propaga errores del servicio y excepciones", async () => {
      despublicarMock.mockResolvedValue({
        ok: false,
        error: "La publicación ya es un borrador.",
      });
      expect(await despublicarContenidoAction(crearFormData({ id: PUBLICACION_ID }))).toEqual({
        ok: false,
        message: "La publicación ya es un borrador.",
      });

      despublicarMock.mockReset();
      despublicarMock.mockRejectedValue(new Error("fallo"));
      expect(await despublicarContenidoAction(crearFormData({ id: PUBLICACION_ID }))).toEqual({
        ok: false,
        message: MENSAJE_GENERAL,
      });
    });
  });
});
