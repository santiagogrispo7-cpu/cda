import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { requerirGestionSocios } from "@/lib/auth/require-admin";
import type { ConfiguracionCuota, GeneracionCuotas } from "@/types/cuotas";
import {
  configurarImporteCuotaAction,
  generarCuotasMensualesAction,
} from "./cuotas-actions";
import { configurarImporteCuota, generarCuotasMensuales } from "./cuotas-service";

vi.mock("@/lib/auth/require-admin", () => ({
  requerirGestionSocios: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("./cuotas-service", () => ({
  MENSAJE_ERROR_GENERAL_CUOTAS:
    "No se pudo completar la operación de cuotas. Intentá nuevamente en unos minutos.",
  configurarImporteCuota: vi.fn(),
  generarCuotasMensuales: vi.fn(),
}));

const requerirMock = vi.mocked(requerirGestionSocios);
const revalidateMock = vi.mocked(revalidatePath);
const configurarMock = vi.mocked(configurarImporteCuota);
const generarMock = vi.mocked(generarCuotasMensuales);

const CONFIGURACION: ConfiguracionCuota = {
  importe_mensual: "5200.50",
  actualizado_en: "2026-12-25T10:00:00.000Z",
};

const GENERACION: GeneracionCuotas = {
  periodo: "2026-12",
  importe_mensual: "5200.50",
  fecha_vencimiento: "2026-12-10",
  fecha_gracia_hasta: "2026-12-15",
  socios_activos: 10,
  generadas: 8,
  existentes: 2,
};

function crearFormData(campos: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [campo, valor] of Object.entries(campos)) {
    formData.set(campo, valor);
  }
  return formData;
}

describe("cuotas-actions", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    requerirMock.mockReset();
    revalidateMock.mockReset();
    configurarMock.mockReset();
    generarMock.mockReset();
    requerirMock.mockResolvedValue({ ok: true, supabase: {} as never, userId: "admin-1" });
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  describe("configurarImporteCuotaAction", () => {
    it("rechaza la operación si la autorización administrativa falla", async () => {
      requerirMock.mockResolvedValue({ ok: false, error: "No autorizado." });

      const resultado = await configurarImporteCuotaAction(
        null,
        crearFormData({ importe: "5200.50" }),
      );

      expect(resultado).toEqual({ ok: false, message: "No autorizado." });
      expect(configurarMock).not.toHaveBeenCalled();
      expect(revalidateMock).not.toHaveBeenCalled();
    });

    it("valida el importe antes de llamar al servicio", async () => {
      const resultado = await configurarImporteCuotaAction(null, crearFormData({}));

      expect(resultado?.ok).toBe(false);
      if (resultado && !resultado.ok) {
        expect(resultado.fieldErrors?.importe).toBeTruthy();
      }
      expect(configurarMock).not.toHaveBeenCalled();

      const invalido = await configurarImporteCuotaAction(
        null,
        crearFormData({ importe: "100,123" }),
      );
      expect(invalido?.ok).toBe(false);
      if (invalido && !invalido.ok) {
        expect(invalido.fieldErrors?.importe).toBeTruthy();
      }
      expect(configurarMock).not.toHaveBeenCalled();
    });

    it("llama al servicio con el texto original y revalida las vistas afectadas", async () => {
      configurarMock.mockResolvedValue({ ok: true, data: CONFIGURACION });

      const resultado = await configurarImporteCuotaAction(
        null,
        crearFormData({ importe: "5200,50" }),
      );

      expect(configurarMock).toHaveBeenCalledWith({ importe: "5200,50" });
      expect(resultado?.ok).toBe(true);
      if (resultado?.ok) {
        expect(resultado.message).toContain("5.200,50");
        expect(resultado.configuracion).toEqual(CONFIGURACION);
      }
      expect(revalidateMock).toHaveBeenCalledWith("/admin/socios/configuracion");
      expect(revalidateMock).toHaveBeenCalledWith("/admin/socios/cuotas");
    });

    it("propaga errores de campo del servicio sin revalidar", async () => {
      configurarMock.mockResolvedValue({
        ok: false,
        error: "El importe debe ser mayor a cero.",
        fieldErrors: { importe: "El importe debe ser mayor a cero." },
      });

      const resultado = await configurarImporteCuotaAction(
        null,
        crearFormData({ importe: "500" }),
      );

      expect(resultado).toEqual({
        ok: false,
        message: "El importe debe ser mayor a cero.",
        fieldErrors: { importe: "El importe debe ser mayor a cero." },
      });
      expect(revalidateMock).not.toHaveBeenCalled();
    });

    it("devuelve un mensaje genérico ante excepciones inesperadas", async () => {
      configurarMock.mockRejectedValue(new Error("fallo interno"));

      const resultado = await configurarImporteCuotaAction(
        null,
        crearFormData({ importe: "5200.50" }),
      );

      expect(resultado).toEqual({
        ok: false,
        message:
          "No se pudo completar la operación de cuotas. Intentá nuevamente en unos minutos.",
      });
      expect(consoleErrorSpy).toHaveBeenCalled();
    });
  });

  describe("generarCuotasMensualesAction", () => {
    it("rechaza la operación si la autorización administrativa falla", async () => {
      requerirMock.mockResolvedValue({ ok: false, error: "No autorizado." });

      const resultado = await generarCuotasMensualesAction(
        null,
        crearFormData({ periodo: "2026-12" }),
      );

      expect(resultado).toEqual({ ok: false, message: "No autorizado." });
      expect(generarMock).not.toHaveBeenCalled();
    });

    it("valida el período antes de llamar al servicio", async () => {
      const resultado = await generarCuotasMensualesAction(
        null,
        crearFormData({ periodo: "2026-13" }),
      );

      expect(resultado?.ok).toBe(false);
      if (resultado && !resultado.ok) {
        expect(resultado.fieldErrors?.periodo).toContain("YYYY-MM");
      }
      expect(generarMock).not.toHaveBeenCalled();
      expect(revalidateMock).not.toHaveBeenCalled();
    });

    it("genera cuotas con el período normalizado e informa el resultado", async () => {
      generarMock.mockResolvedValue({ ok: true, data: GENERACION });

      const resultado = await generarCuotasMensualesAction(
        null,
        crearFormData({ periodo: " 2026-12 " }),
      );

      expect(generarMock).toHaveBeenCalledWith({ periodo: "2026-12" });
      expect(resultado?.ok).toBe(true);
      if (resultado?.ok) {
        expect(resultado.message).toContain("12/2026");
        expect(resultado.message).toContain("8 generadas");
        expect(resultado.message).toContain("2 ya existentes");
        expect(resultado.generacion).toEqual(GENERACION);
      }
      expect(revalidateMock).toHaveBeenCalledWith("/admin/socios/configuracion");
      expect(revalidateMock).toHaveBeenCalledWith("/admin/socios/cuotas");
    });

    it("propaga errores del servicio y excepciones inesperadas", async () => {
      generarMock.mockResolvedValue({
        ok: false,
        error: "Configurá el importe mensual antes de generar cuotas.",
      });

      const fallo = await generarCuotasMensualesAction(
        null,
        crearFormData({ periodo: "2026-12" }),
      );
      expect(fallo).toEqual({
        ok: false,
        message: "Configurá el importe mensual antes de generar cuotas.",
      });
      expect(revalidateMock).not.toHaveBeenCalled();

      generarMock.mockRejectedValue(new Error("boom"));
      const excepcion = await generarCuotasMensualesAction(
        null,
        crearFormData({ periodo: "2026-12" }),
      );
      expect(excepcion).toEqual({
        ok: false,
        message:
          "No se pudo completar la operación de cuotas. Intentá nuevamente en unos minutos.",
      });
      expect(consoleErrorSpy).toHaveBeenCalled();
    });
  });
});
