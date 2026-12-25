import { describe, expect, it } from "vitest";
import { formatearCentavosComoMoneda, formatearMoneda } from "./moneda";

describe("formateo de moneda", () => {
  it("formatea importes decimales de la base como moneda argentina", () => {
    const resultado = formatearMoneda("5200.00");
    expect(resultado).toContain("5.200,00");
    expect(resultado).toContain("$");
  });

  it("formatea centavos enteros como moneda argentina", () => {
    const resultado = formatearCentavosComoMoneda(123456);
    expect(resultado).toContain("1.234,56");
  });

  it("muestra un guion para valores ausentes o inválidos", () => {
    expect(formatearMoneda(null)).toBe("—");
    expect(formatearMoneda(undefined)).toBe("—");
    expect(formatearMoneda("importe-invalido")).toBe("—");
    expect(formatearCentavosComoMoneda(1.5)).toBe("—");
  });
});
