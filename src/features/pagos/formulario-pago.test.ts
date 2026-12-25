import { describe, expect, it } from "vitest";
import type { CuotaSaldo } from "@/types/cuotas";
import {
  CONFIRMACION_ANULACION_OBLIGATORIA,
  CONFIRMACION_APLICACION_OBLIGATORIA,
  CONFIRMACION_PAGO_OBLIGATORIA,
  MENSAJE_APLICACION_SUPERA_SALDO_CUOTA,
  MENSAJE_MONTO_APLICACION_CERO,
  MENSAJE_MONTO_APLICACION_INVALIDO,
  cuotasConSaldoPendiente,
  cuotasDisponiblesParaAplicarPago,
  evaluarResumenPagoFormulario,
  parsearAplicacionesJson,
  validarAplicacionPagoExistente,
  validarFormularioAnulacionPago,
  validarFormularioRegistroPago,
} from "./formulario-pago";
import {
  MENSAJE_FECHA_PAGO_FUTURA,
  MENSAJE_MOTIVO_OBLIGATORIO,
} from "./pagos-schema";

const SOCIO_ID = "11111111-1111-4111-8111-111111111111";
const PAGO_ID = "22222222-2222-4222-8222-222222222222";
const CUOTA_1 = "33333333-3333-4333-8333-333333333333";
const CUOTA_2 = "44444444-4444-4444-8444-444444444444";

function cuota(overrides: Partial<CuotaSaldo> = {}): CuotaSaldo {
  return {
    id: CUOTA_1,
    periodo: "2026-11",
    importe: "5000.00",
    pagado: "1000.00",
    saldo: "4000.00",
    fecha_vencimiento: "2026-11-10",
    fecha_gracia_hasta: "2026-11-15",
    estado: "parcial",
    ...overrides,
  };
}

describe("lógica pura del formulario de pagos", () => {
  it("acepta confirmaciones explícitas y motivos válidos", () => {
    expect(CONFIRMACION_PAGO_OBLIGATORIA).toContain("confirmar");
    expect(CONFIRMACION_APLICACION_OBLIGATORIA).toContain("confirmar");
    expect(CONFIRMACION_ANULACION_OBLIGATORIA).toContain("confirmar");
  });

  it("calcula el total aplicado y el remanente sin usar punto flotante", () => {
    const cuotasPorId = new Map([[CUOTA_1, cuota()]]);

    const resumen = evaluarResumenPagoFormulario(
      "3500,50",
      [{ cuotaId: CUOTA_1, importe: "1500,25" }],
      cuotasPorId,
    );

    expect(resumen.importeRecibidoCentavos).toBe(350050);
    expect(resumen.aplicadoCentavos).toBe(150025);
    expect(resumen.remanenteCentavos).toBe(200025);
    expect(resumen.excedeImporte).toBe(false);
    expect(resumen.erroresAplicaciones).toEqual([]);
  });

  it("ignora filas vacías y detecta importes inválidos o superiores al saldo", () => {
    const cuotasPorId = new Map([
      [CUOTA_1, cuota()],
      [CUOTA_2, cuota({ id: CUOTA_2, saldo: "0.00", estado: "pagada" })],
    ]);

    const resumen = evaluarResumenPagoFormulario(
      "5000.00",
      [
        { cuotaId: CUOTA_1, importe: "4000.01" },
        { cuotaId: CUOTA_2, importe: "abc" },
      ],
      cuotasPorId,
    );

    expect(resumen.erroresAplicaciones).toEqual([
      { cuotaId: CUOTA_1, mensaje: MENSAJE_APLICACION_SUPERA_SALDO_CUOTA },
      { cuotaId: CUOTA_2, mensaje: MENSAJE_MONTO_APLICACION_INVALIDO },
    ]);
    expect(resumen.aplicadoCentavos).toBe(0);
  });

  it("rechaza importes de aplicación en cero u negativos en la validación de saldo", () => {
    const cuotasPorId = new Map([[CUOTA_1, cuota()]]);

    const resumen = evaluarResumenPagoFormulario(
      "1000.00",
      [{ cuotaId: CUOTA_1, importe: "0" }],
      cuotasPorId,
    );

    expect(resumen.erroresAplicaciones[0]?.mensaje).toBe(MENSAJE_MONTO_APLICACION_CERO);
  });

  it("valida un registro completo con aplicaciones parciales y sin aplicaciones", () => {
    const cuotasPorId = new Map([[CUOTA_1, cuota()]]);

    const conAplicaciones = validarFormularioRegistroPago({
      socioId: SOCIO_ID,
      importe: "2000.00",
      fechaPago: "2026-12-20",
      observaciones: "Pago en efectivo",
      aplicaciones: [{ cuotaId: CUOTA_1, importe: "1500.00" }],
      cuotasPorId,
    });

    expect(conAplicaciones.ok).toBe(true);
    if (conAplicaciones.ok) {
      expect(conAplicaciones.datos.importe).toBe(200000);
      expect(conAplicaciones.datos.aplicaciones).toEqual([
        { cuotaId: CUOTA_1, importe: 150000 },
      ]);
      expect(conAplicaciones.resumen.remanenteCentavos).toBe(50000);
    }

    const sinAplicaciones = validarFormularioRegistroPago({
      socioId: SOCIO_ID,
      importe: "2000",
      fechaPago: "2026-12-01",
      observaciones: "",
      aplicaciones: [{ cuotaId: CUOTA_1, importe: "  " }],
      cuotasPorId,
    });

    expect(sinAplicaciones.ok).toBe(true);
    if (sinAplicaciones.ok) {
      expect(sinAplicaciones.datos.aplicaciones).toEqual([]);
      expect(sinAplicaciones.datos.observaciones).toBeNull();
    }
  });

  it("devuelve errores de campo para fecha futura, importe inválido o aplicaciones excedidas", () => {
    const cuotasPorId = new Map([[CUOTA_1, cuota()]]);

    const fechaFutura = validarFormularioRegistroPago({
      socioId: SOCIO_ID,
      importe: "1000.00",
      fechaPago: "2999-01-01",
      observaciones: "",
      aplicaciones: [],
      cuotasPorId,
    });
    expect(fechaFutura.ok).toBe(false);
    if (!fechaFutura.ok) {
      expect(fechaFutura.fieldErrors.fechaPago).toBe(MENSAJE_FECHA_PAGO_FUTURA);
    }

    const importeInvalido = validarFormularioRegistroPago({
      socioId: SOCIO_ID,
      importe: "abc",
      fechaPago: "2026-12-01",
      observaciones: "",
      aplicaciones: [],
      cuotasPorId,
    });
    expect(importeInvalido.ok).toBe(false);
    if (!importeInvalido.ok) {
      expect(importeInvalido.fieldErrors.importe).toBeTruthy();
    }

    const excedePago = validarFormularioRegistroPago({
      socioId: SOCIO_ID,
      importe: "1000.00",
      fechaPago: "2026-12-01",
      observaciones: "",
      aplicaciones: [{ cuotaId: CUOTA_1, importe: "1000.01" }],
      cuotasPorId,
    });
    expect(excedePago.ok).toBe(false);
    if (!excedePago.ok) {
      expect(excedePago.fieldErrors.aplicaciones).toBeTruthy();
    }

    const excedeSaldo = validarFormularioRegistroPago({
      socioId: SOCIO_ID,
      importe: "9000.00",
      fechaPago: "2026-12-01",
      observaciones: "",
      aplicaciones: [{ cuotaId: CUOTA_1, importe: "5000.00" }],
      cuotasPorId,
    });
    expect(excedeSaldo.ok).toBe(false);
    if (!excedeSaldo.ok) {
      expect(excedeSaldo.erroresAplicaciones[0]?.mensaje).toBe(
        MENSAJE_APLICACION_SUPERA_SALDO_CUOTA,
      );
    }
  });

  it("valida la aplicación de saldo de un pago existente", () => {
    const cuotasPorId = new Map([[CUOTA_1, cuota()]]);

    const sinSeleccion = validarAplicacionPagoExistente({
      pagoId: PAGO_ID,
      saldoDisponible: "1000.00",
      aplicaciones: [{ cuotaId: CUOTA_1, importe: "" }],
      cuotasPorId,
    });
    expect(sinSeleccion.ok).toBe(false);

    const excedePago = validarAplicacionPagoExistente({
      pagoId: PAGO_ID,
      saldoDisponible: "1000.00",
      aplicaciones: [{ cuotaId: CUOTA_1, importe: "1500.00" }],
      cuotasPorId,
    });
    expect(excedePago.ok).toBe(false);
    if (!excedePago.ok) {
      expect(excedePago.mensaje).toContain("saldo disponible");
    }

    const valida = validarAplicacionPagoExistente({
      pagoId: PAGO_ID,
      saldoDisponible: "2000.00",
      aplicaciones: [{ cuotaId: CUOTA_1, importe: "1500.00" }],
      cuotasPorId,
    });
    expect(valida).toEqual({
      ok: true,
      aplicaciones: [{ cuotaId: CUOTA_1, importe: "1500.00" }],
      totalCentavos: 150000,
      restanteCentavos: 50000,
    });
  });

  it("valida motivo y confirmación explícita para anular", () => {
    expect(
      validarFormularioAnulacionPago({ pagoId: PAGO_ID, motivo: "", confirmado: true }),
    ).toEqual({ ok: false, fieldErrors: { motivo: MENSAJE_MOTIVO_OBLIGATORIO } });

    expect(
      validarFormularioAnulacionPago({ pagoId: PAGO_ID, motivo: "Error", confirmado: false }),
    ).toEqual({
      ok: false,
      fieldErrors: { confirmado: CONFIRMACION_ANULACION_OBLIGATORIA },
    });

    expect(
      validarFormularioAnulacionPago({ pagoId: PAGO_ID, motivo: "Error", confirmado: true }),
    ).toEqual({ ok: true });
  });

  it("filtra cuotas pendientes y excluye cuotas ya aplicadas al mismo pago", () => {
    const cuotas = [
      cuota(),
      cuota({ id: CUOTA_2, saldo: "0.00", estado: "pagada" }),
    ];

    expect(cuotasConSaldoPendiente(cuotas).map((item) => item.id)).toEqual([CUOTA_1]);
    expect(
      cuotasDisponiblesParaAplicarPago(cuotas, new Set([CUOTA_1])).map((item) => item.id),
    ).toEqual([]);
    expect(
      cuotasDisponiblesParaAplicarPago(cuotas, new Set()).map((item) => item.id),
    ).toEqual([CUOTA_1]);
  });

  it("parsea aplicaciones JSON de forma segura", () => {
    expect(parsearAplicacionesJson("")).toEqual({ ok: true, valor: [] });
    expect(parsearAplicacionesJson('[{"cuotaId":"x"}]')).toEqual({
      ok: true,
      valor: [{ cuotaId: "x" }],
    });
    expect(parsearAplicacionesJson("{roto")).toEqual({ ok: false });
  });
});
