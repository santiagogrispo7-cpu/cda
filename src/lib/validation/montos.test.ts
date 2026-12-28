import { describe, expect, it } from "vitest";
import {
  IMPORTE_MAXIMO_CENTAVOS,
  MENSAJE_IMPORTE_CERO,
  MENSAJE_IMPORTE_INVALIDO,
  MENSAJE_IMPORTE_MAXIMO,
  MENSAJE_IMPORTE_OBLIGATORIO,
  centavosAImporteNumericoRpc,
  formatearCentavosAImporteDecimal,
  importeDecimalSchema,
  importeDecimalTablaSchema,
  importeMonetarioInputSchema,
  parsearImporteACentavos,
} from "./montos";

describe("parsearImporteACentavos", () => {
  it.each([
    ["1234.56", 123_456],
    ["1234,56", 123_456],
    ["1234,5", 123_450],
    ["1234.", null],
    ["0.01", 1],
    ["0", 0],
    ["0,00", 0],
    [" 10 ", 1_000],
    ["9999999999,99", IMPORTE_MAXIMO_CENTAVOS],
  ])("interpreta %j como %j centavos", (valor, esperado) => {
    expect(parsearImporteACentavos(valor)).toBe(esperado);
  });

  it.each([
    "",
    "   ",
    "abc",
    "-1",
    "1.234",
    "1,234",
    "1 000",
    "1,2,3",
    "1234567890123",
    ".50",
    "10.",
  ])("devuelve null para %j", (valor) => {
    expect(parsearImporteACentavos(valor)).toBeNull();
  });
});

describe("formatearCentavosAImporteDecimal y centavosAImporteNumericoRpc", () => {
  it("formatea centavos enteros con dos decimales", () => {
    expect(formatearCentavosAImporteDecimal(0)).toBe("0.00");
    expect(formatearCentavosAImporteDecimal(5)).toBe("0.05");
    expect(formatearCentavosAImporteDecimal(123_456)).toBe("1234.56");
    expect(formatearCentavosAImporteDecimal(IMPORTE_MAXIMO_CENTAVOS)).toBe("9999999999.99");
  });

  it("convierte centavos a número de RPC pasando por el texto decimal", () => {
    expect(centavosAImporteNumericoRpc(200_050)).toBe(2000.5);
    expect(centavosAImporteNumericoRpc(319_950)).toBe(3199.5);
    expect(centavosAImporteNumericoRpc(123_456)).toBe(1234.56);
  });

  it("rechaza centavos negativos o no enteros", () => {
    expect(() => formatearCentavosAImporteDecimal(-1)).toThrow(RangeError);
    expect(() => formatearCentavosAImporteDecimal(10.5)).toThrow(RangeError);
    expect(() => centavosAImporteNumericoRpc(-1)).toThrow(RangeError);
    expect(() => centavosAImporteNumericoRpc(10.5)).toThrow(RangeError);
  });
});

describe("schemas de importes", () => {
  it("importeMonetarioInputSchema normaliza a centavos", () => {
    const result = importeMonetarioInputSchema.safeParse(" 5200,50 ");

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toBe(520_050);
    }
  });

  it("importeMonetarioInputSchema informa errores específicos", () => {
    const vacio = importeMonetarioInputSchema.safeParse("   ");
    expect(vacio.success).toBe(false);
    if (!vacio.success) {
      expect(vacio.error.issues[0]?.message).toBe(MENSAJE_IMPORTE_OBLIGATORIO);
    }

    const cero = importeMonetarioInputSchema.safeParse("0");
    expect(cero.success).toBe(false);
    if (!cero.success) {
      expect(cero.error.issues[0]?.message).toBe(MENSAJE_IMPORTE_CERO);
    }

    const decimales = importeMonetarioInputSchema.safeParse("10.123");
    expect(decimales.success).toBe(false);
    if (!decimales.success) {
      expect(decimales.error.issues[0]?.message).toBe(MENSAJE_IMPORTE_INVALIDO);
    }

    const maximo = importeMonetarioInputSchema.safeParse("10000000000");
    expect(maximo.success).toBe(false);
    if (!maximo.success) {
      expect(maximo.error.issues[0]?.message).toBe(MENSAJE_IMPORTE_MAXIMO);
    }
  });

  it("importeDecimalSchema acepta solo importes de salida válidos", () => {
    expect(importeDecimalSchema.safeParse("0.00").success).toBe(true);
    expect(importeDecimalSchema.safeParse("5200.50").success).toBe(true);

    for (const invalido of ["5200", "01.00", "1.5", "1,00", 5200]) {
      expect(importeDecimalSchema.safeParse(invalido).success).toBe(false);
    }
  });

  it("importeDecimalTablaSchema normaliza importes de columnas numeric de PostgREST", () => {
    expect(importeDecimalTablaSchema.parse("0.00")).toBe("0.00");
    expect(importeDecimalTablaSchema.parse("5200.50")).toBe("5200.50");
    expect(importeDecimalTablaSchema.parse(5200)).toBe("5200.00");
    expect(importeDecimalTablaSchema.parse(5200.5)).toBe("5200.50");
    expect(importeDecimalTablaSchema.parse(0)).toBe("0.00");
    expect(importeDecimalTablaSchema.parse(0.25)).toBe("0.25");
    expect(importeDecimalTablaSchema.parse(9999999999.99)).toBe("9999999999.99");
  });

  it("importeDecimalTablaSchema rechaza formatos o rangos inválidos", () => {
    for (const invalido of [
      "5200",
      "01.00",
      "1.5",
      "1,00",
      "",
      "10000000000.00",
      -1,
      -0.5,
      1.234,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      10_000_000_000,
      null,
      undefined,
    ]) {
      expect(importeDecimalTablaSchema.safeParse(invalido).success).toBe(false);
    }
  });
});
