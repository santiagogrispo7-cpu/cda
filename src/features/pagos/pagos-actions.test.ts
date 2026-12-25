import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { requerirGestionSocios } from "@/lib/auth/require-admin";
import type { Pago } from "@/types/pagos";
import {
  CONFIRMACION_ANULACION_OBLIGATORIA,
  CONFIRMACION_APLICACION_OBLIGATORIA,
  CONFIRMACION_PAGO_OBLIGATORIA,
} from "./formulario-pago";
import {
  MENSAJE_APLICACIONES_INVALIDAS,
  MENSAJE_APLICACIONES_OBLIGATORIAS,
  MENSAJE_CUOTA_REPETIDA,
  MENSAJE_MOTIVO_LARGO,
  MENSAJE_MOTIVO_OBLIGATORIO,
} from "./pagos-schema";
import {
  anularPagoAction,
  aplicarPagoAction,
  registrarPagoAction,
} from "./pagos-actions";
import {
  anularPago,
  aplicarPagoACuotas,
  registrarPago,
} from "./pagos-service";

vi.mock("@/lib/auth/require-admin", () => ({
  requerirGestionSocios: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("./pagos-service", () => ({
  MENSAJE_ERROR_GENERAL_PAGOS:
    "No se pudo completar la operación de pagos. Intentá nuevamente en unos minutos.",
  registrarPago: vi.fn(),
  aplicarPagoACuotas: vi.fn(),
  anularPago: vi.fn(),
}));

const requerirMock = vi.mocked(requerirGestionSocios);
const revalidateMock = vi.mocked(revalidatePath);
const registrarMock = vi.mocked(registrarPago);
const aplicarMock = vi.mocked(aplicarPagoACuotas);
const anularMock = vi.mocked(anularPago);

const SOCIO_ID = "11111111-1111-4111-8111-111111111111";
const PAGO_ID = "22222222-2222-4222-8222-222222222222";
const CUOTA_1 = "33333333-3333-4333-8333-333333333333";
const CUOTA_2 = "44444444-4444-4444-8444-444444444444";
const ADMIN_ID = "55555555-5555-4555-8555-555555555555";

const APLICACION = {
  id: 1,
  pago_id: PAGO_ID,
  cuota_id: CUOTA_1,
  importe: "1500.25",
  aplicado_por: ADMIN_ID,
  creado_en: "2026-12-20T12:00:00.000Z",
  revertida_en: null,
  revertida_por: null,
  motivo_reversion: null,
};

const PAGO: Pago = {
  id: PAGO_ID,
  socio_id: SOCIO_ID,
  importe: "2000.25",
  fecha_pago: "2026-12-20",
  observaciones: "Pago en efectivo",
  registrado_por: ADMIN_ID,
  creado_en: "2026-12-20T12:00:00.000Z",
  estado: "activo",
  anulado_en: null,
  anulado_por: null,
  motivo_anulacion: null,
  importe_aplicado: "1500.25",
  saldo_disponible: "500.00",
  aplicaciones: [APLICACION],
};

function crearFormData(campos: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [campo, valor] of Object.entries(campos)) {
    formData.set(campo, valor);
  }
  return formData;
}

function datosPagoValidos(overrides: Record<string, string> = {}) {
  return {
    socioId: SOCIO_ID,
    importe: "2000,25",
    fechaPago: "2026-12-20",
    observaciones: "Pago en efectivo",
    aplicaciones: JSON.stringify([{ cuotaId: CUOTA_1, importe: "1500,25" }]),
    confirmado: "true",
    ...overrides,
  };
}

describe("pagos-actions", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    requerirMock.mockReset();
    revalidateMock.mockReset();
    registrarMock.mockReset();
    aplicarMock.mockReset();
    anularMock.mockReset();
    requerirMock.mockResolvedValue({ ok: true, supabase: {} as never, userId: ADMIN_ID });
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  describe("registrarPagoAction", () => {
    it("rechaza la operación si la autorización falla", async () => {
      requerirMock.mockResolvedValue({ ok: false, error: "No autorizado." });

      const resultado = await registrarPagoAction(null, crearFormData(datosPagoValidos()));

      expect(resultado).toEqual({ ok: false, message: "No autorizado." });
      expect(registrarMock).not.toHaveBeenCalled();
      expect(revalidateMock).not.toHaveBeenCalled();
    });

    it("rechaza JSON de aplicaciones inválido sin llamar al servicio", async () => {
      const resultado = await registrarPagoAction(
        null,
        crearFormData(datosPagoValidos({ aplicaciones: "{roto" })),
      );

      expect(resultado?.ok).toBe(false);
      if (resultado && !resultado.ok) {
        expect(resultado.fieldErrors?.aplicaciones).toBe(MENSAJE_APLICACIONES_INVALIDAS);
      }
      expect(registrarMock).not.toHaveBeenCalled();
    });

    it("exige confirmación explícita del registro", async () => {
      for (const confirmado of ["", "false"]) {
        const resultado = await registrarPagoAction(
          null,
          crearFormData(datosPagoValidos({ confirmado })),
        );

        expect(resultado?.ok).toBe(false);
        if (resultado && !resultado.ok) {
          expect(resultado.fieldErrors?.confirmado).toBe(CONFIRMACION_PAGO_OBLIGATORIA);
        }
      }
      expect(registrarMock).not.toHaveBeenCalled();
    });

    it("valida socio, importe y fecha con el esquema compartido", async () => {
      const resultado = await registrarPagoAction(
        null,
        crearFormData(
          datosPagoValidos({
            socioId: "invalido",
            importe: "0",
            fechaPago: "2999-01-01",
          }),
        ),
      );

      expect(resultado?.ok).toBe(false);
      if (resultado && !resultado.ok) {
        expect(resultado.fieldErrors?.socioId).toBeTruthy();
        expect(resultado.fieldErrors?.importe).toBeTruthy();
        expect(resultado.fieldErrors?.fechaPago).toBeTruthy();
      }
      expect(registrarMock).not.toHaveBeenCalled();
    });

    it("rechaza cuotas repetidas en las aplicaciones", async () => {
      const resultado = await registrarPagoAction(
        null,
        crearFormData(
          datosPagoValidos({
            importe: "1000.00",
            aplicaciones: JSON.stringify([
              { cuotaId: CUOTA_1, importe: "100.00" },
              { cuotaId: CUOTA_1, importe: "200.00" },
            ]),
          }),
        ),
      );

      expect(resultado?.ok).toBe(false);
      if (resultado && !resultado.ok) {
        expect(resultado.fieldErrors?.aplicaciones).toBe(MENSAJE_CUOTA_REPETIDA);
      }
      expect(registrarMock).not.toHaveBeenCalled();
    });

    it("registra el pago pasando los textos originales al servicio y revalida", async () => {
      registrarMock.mockResolvedValue({ ok: true, data: PAGO });

      const formData = crearFormData(
        datosPagoValidos({
          aplicaciones: JSON.stringify([
            { cuotaId: CUOTA_1, importe: "1500,25" },
            { cuotaId: CUOTA_2, importe: "500.00" },
          ]),
        }),
      );
      const resultado = await registrarPagoAction(null, formData);

      expect(registrarMock).toHaveBeenCalledWith({
        socioId: SOCIO_ID,
        importe: "2000,25",
        fechaPago: "2026-12-20",
        observaciones: "Pago en efectivo",
        aplicaciones: [
          { cuotaId: CUOTA_1, importe: "1500,25" },
          { cuotaId: CUOTA_2, importe: "500.00" },
        ],
      });
      expect(resultado).toEqual({
        ok: true,
        message: "Pago registrado correctamente.",
        pago: PAGO,
      });

      expect(revalidateMock).toHaveBeenCalledWith("/admin/socios/cuotas");
      expect(revalidateMock).toHaveBeenCalledWith("/admin/socios/pagos");
      expect(revalidateMock).toHaveBeenCalledWith("/admin/socios/pagos/nuevo");
      expect(revalidateMock).toHaveBeenCalledWith(`/admin/socios/pagos/${PAGO_ID}`);
      expect(revalidateMock).toHaveBeenCalledWith(`/admin/socios/${SOCIO_ID}`);
      expect(revalidateMock).toHaveBeenCalledWith(`/admin/socios/cuotas/${CUOTA_1}`);
      expect(revalidateMock).toHaveBeenCalledWith(`/admin/socios/cuotas/${CUOTA_2}`);
    });

    it("permite registrar pagos sin aplicaciones", async () => {
      registrarMock.mockResolvedValue({
        ok: true,
        data: { ...PAGO, aplicaciones: [], importe_aplicado: "0.00", saldo_disponible: "2000.25" },
      });

      const resultado = await registrarPagoAction(
        null,
        crearFormData(
          datosPagoValidos({ aplicaciones: "", observaciones: "" }),
        ),
      );

      expect(resultado?.ok).toBe(true);
      expect(registrarMock).toHaveBeenCalledWith({
        socioId: SOCIO_ID,
        importe: "2000,25",
        fechaPago: "2026-12-20",
        observaciones: "",
        aplicaciones: [],
      });
    });

    it("propaga errores del servicio y excepciones inesperadas", async () => {
      registrarMock.mockResolvedValue({
        ok: false,
        error: "El importe debe ser mayor a cero.",
        fieldErrors: { importe: "El importe debe ser mayor a cero." },
      });

      const fallo = await registrarPagoAction(null, crearFormData(datosPagoValidos()));
      expect(fallo).toEqual({
        ok: false,
        message: "El importe debe ser mayor a cero.",
        fieldErrors: { importe: "El importe debe ser mayor a cero." },
      });
      expect(revalidateMock).not.toHaveBeenCalled();

      registrarMock.mockRejectedValue(new Error("boom"));
      const excepcion = await registrarPagoAction(null, crearFormData(datosPagoValidos()));
      expect(excepcion).toEqual({
        ok: false,
        message:
          "No se pudo completar la operación de pagos. Intentá nuevamente en unos minutos.",
      });
      expect(consoleErrorSpy).toHaveBeenCalled();
    });
  });

  describe("aplicarPagoAction", () => {
    const datosAplicacion = (overrides: Record<string, string> = {}) => ({
      pagoId: PAGO_ID,
      aplicaciones: JSON.stringify([{ cuotaId: CUOTA_1, importe: "1500,25" }]),
      confirmado: "true",
      ...overrides,
    });

    it("rechaza la operación sin autorización", async () => {
      requerirMock.mockResolvedValue({ ok: false, error: "No autorizado." });

      const resultado = await aplicarPagoAction(null, crearFormData(datosAplicacion()));
      expect(resultado).toEqual({ ok: false, message: "No autorizado." });
      expect(aplicarMock).not.toHaveBeenCalled();
    });

    it("valida JSON, aplicaciones obligatorias, pago y confirmación explícita", async () => {
      const jsonInvalido = await aplicarPagoAction(
        null,
        crearFormData(datosAplicacion({ aplicaciones: "{" })),
      );
      expect(jsonInvalido?.ok).toBe(false);
      if (jsonInvalido && !jsonInvalido.ok) {
        expect(jsonInvalido.fieldErrors?.aplicaciones).toBe(MENSAJE_APLICACIONES_INVALIDAS);
      }

      const sinAplicaciones = await aplicarPagoAction(
        null,
        crearFormData(datosAplicacion({ aplicaciones: "[]" })),
      );
      expect(sinAplicaciones?.ok).toBe(false);
      if (sinAplicaciones && !sinAplicaciones.ok) {
        expect(sinAplicaciones.fieldErrors?.aplicaciones).toBe(
          MENSAJE_APLICACIONES_OBLIGATORIAS,
        );
      }

      const pagoInvalido = await aplicarPagoAction(
        null,
        crearFormData(datosAplicacion({ pagoId: "x" })),
      );
      expect(pagoInvalido?.ok).toBe(false);
      if (pagoInvalido && !pagoInvalido.ok) {
        expect(pagoInvalido.fieldErrors?.pagoId).toBeTruthy();
      }

      const sinConfirmacion = await aplicarPagoAction(
        null,
        crearFormData(datosAplicacion({ confirmado: "" })),
      );
      expect(sinConfirmacion?.ok).toBe(false);
      if (sinConfirmacion && !sinConfirmacion.ok) {
        expect(sinConfirmacion.fieldErrors?.confirmado).toBe(
          CONFIRMACION_APLICACION_OBLIGATORIA,
        );
      }

      expect(aplicarMock).not.toHaveBeenCalled();
    });

    it("aplica el pago con los textos originales y revalida pago, cuotas y socio", async () => {
      aplicarMock.mockResolvedValue({
        ok: true,
        data: { ...PAGO, aplicaciones: [APLICACION, { ...APLICACION, id: 2, cuota_id: CUOTA_2 }] },
      });

      const resultado = await aplicarPagoAction(
        null,
        crearFormData(
          datosAplicacion({
            aplicaciones: JSON.stringify([
              { cuotaId: CUOTA_1, importe: "1500,25" },
              { cuotaId: CUOTA_2, importe: "500.00" },
            ]),
          }),
        ),
      );

      expect(aplicarMock).toHaveBeenCalledWith({
        pagoId: PAGO_ID,
        aplicaciones: [
          { cuotaId: CUOTA_1, importe: "1500,25" },
          { cuotaId: CUOTA_2, importe: "500.00" },
        ],
      });
      expect(resultado).toEqual({
        ok: true,
        message: "Pago aplicado a las cuotas seleccionadas.",
        pago: { ...PAGO, aplicaciones: [APLICACION, { ...APLICACION, id: 2, cuota_id: CUOTA_2 }] },
      });
      expect(revalidateMock).toHaveBeenCalledWith(`/admin/socios/pagos/${PAGO_ID}`);
      expect(revalidateMock).toHaveBeenCalledWith("/admin/socios/pagos");
      expect(revalidateMock).toHaveBeenCalledWith("/admin/socios/cuotas");
      expect(revalidateMock).toHaveBeenCalledWith(`/admin/socios/${SOCIO_ID}`);
      expect(revalidateMock).toHaveBeenCalledWith(`/admin/socios/cuotas/${CUOTA_1}`);
      expect(revalidateMock).toHaveBeenCalledWith(`/admin/socios/cuotas/${CUOTA_2}`);
    });

    it("propaga errores del servicio y excepciones inesperadas", async () => {
      aplicarMock.mockResolvedValue({
        ok: false,
        error: "Las aplicaciones superan el saldo disponible del pago.",
        fieldErrors: { aplicaciones: "Las aplicaciones superan el saldo disponible del pago." },
      });

      const fallo = await aplicarPagoAction(null, crearFormData(datosAplicacion()));
      expect(fallo).toEqual({
        ok: false,
        message: "Las aplicaciones superan el saldo disponible del pago.",
        fieldErrors: { aplicaciones: "Las aplicaciones superan el saldo disponible del pago." },
      });
      expect(revalidateMock).not.toHaveBeenCalled();

      aplicarMock.mockRejectedValue(new Error("boom"));
      const excepcion = await aplicarPagoAction(null, crearFormData(datosAplicacion()));
      expect(excepcion).toEqual({
        ok: false,
        message:
          "No se pudo completar la operación de pagos. Intentá nuevamente en unos minutos.",
      });
      expect(consoleErrorSpy).toHaveBeenCalled();
    });
  });

  describe("anularPagoAction", () => {
    const datosAnulacion = (overrides: Record<string, string> = {}) => ({
      pagoId: PAGO_ID,
      motivo: "Pago registrado por error",
      confirmado: "true",
      ...overrides,
    });

    it("rechaza la operación sin autorización", async () => {
      requerirMock.mockResolvedValue({ ok: false, error: "No autorizado." });

      const resultado = await anularPagoAction(null, crearFormData(datosAnulacion()));
      expect(resultado).toEqual({ ok: false, message: "No autorizado." });
      expect(anularMock).not.toHaveBeenCalled();
    });

    it("exige motivo válido y confirmación explícita antes de anular", async () => {
      const sinDatos = await anularPagoAction(
        null,
        crearFormData({ pagoId: PAGO_ID, motivo: "", confirmado: "" }),
      );
      expect(sinDatos?.ok).toBe(false);
      if (sinDatos && !sinDatos.ok) {
        expect(sinDatos.fieldErrors?.motivo).toBe(MENSAJE_MOTIVO_OBLIGATORIO);
        expect(sinDatos.fieldErrors?.confirmado).toBe(CONFIRMACION_ANULACION_OBLIGATORIA);
      }

      const motivoLargo = await anularPagoAction(
        null,
        crearFormData(datosAnulacion({ motivo: "a".repeat(301) })),
      );
      expect(motivoLargo?.ok).toBe(false);
      if (motivoLargo && !motivoLargo.ok) {
        expect(motivoLargo.fieldErrors?.motivo).toBe(MENSAJE_MOTIVO_LARGO);
      }

      const pagoInvalido = await anularPagoAction(
        null,
        crearFormData(datosAnulacion({ pagoId: "invalido" })),
      );
      expect(pagoInvalido?.ok).toBe(false);
      if (pagoInvalido && !pagoInvalido.ok) {
        expect(pagoInvalido.fieldErrors?.pagoId).toBeTruthy();
      }

      expect(anularMock).not.toHaveBeenCalled();
    });

    it("anula el pago con el motivo original y revalida pago, cuotas y socio", async () => {
      const pagoAnulado: Pago = {
        ...PAGO,
        estado: "anulado",
        anulado_en: "2026-12-25T10:00:00.000Z",
        anulado_por: ADMIN_ID,
        motivo_anulacion: "Pago registrado por error",
        importe_aplicado: "0.00",
        saldo_disponible: "0.00",
        aplicaciones: [
          {
            ...APLICACION,
            revertida_en: "2026-12-25T10:00:00.000Z",
            revertida_por: ADMIN_ID,
            motivo_reversion: "Pago registrado por error",
          },
        ],
      };
      anularMock.mockResolvedValue({ ok: true, data: pagoAnulado });

      const resultado = await anularPagoAction(
        null,
        crearFormData(datosAnulacion({ motivo: "  Pago registrado por error  " })),
      );

      expect(anularMock).toHaveBeenCalledWith({
        pagoId: PAGO_ID,
        motivo: "  Pago registrado por error  ",
      });
      expect(resultado).toEqual({
        ok: true,
        message:
          "Pago anulado. Se revirtieron sus aplicaciones y se actualizaron las cuotas.",
        pago: pagoAnulado,
      });
      expect(revalidateMock).toHaveBeenCalledWith(`/admin/socios/pagos/${PAGO_ID}`);
      expect(revalidateMock).toHaveBeenCalledWith("/admin/socios/pagos");
      expect(revalidateMock).toHaveBeenCalledWith("/admin/socios/cuotas");
      expect(revalidateMock).toHaveBeenCalledWith(`/admin/socios/${SOCIO_ID}`);
      expect(revalidateMock).toHaveBeenCalledWith(`/admin/socios/cuotas/${CUOTA_1}`);
    });

    it("propaga errores del servicio y excepciones inesperadas", async () => {
      anularMock.mockResolvedValue({
        ok: false,
        error: "El pago ya está anulado.",
      });

      const fallo = await anularPagoAction(null, crearFormData(datosAnulacion()));
      expect(fallo).toEqual({ ok: false, message: "El pago ya está anulado." });
      expect(revalidateMock).not.toHaveBeenCalled();

      anularMock.mockRejectedValue(new Error("boom"));
      const excepcion = await anularPagoAction(null, crearFormData(datosAnulacion()));
      expect(excepcion).toEqual({
        ok: false,
        message:
          "No se pudo completar la operación de pagos. Intentá nuevamente en unos minutos.",
      });
      expect(consoleErrorSpy).toHaveBeenCalled();
    });
  });
});
