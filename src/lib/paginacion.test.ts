import { describe, expect, it } from "vitest";
import { calcularTotalPaginas, interpretarPagina, rangoPagina } from "./paginacion";

describe("paginación", () => {
  it("interpreta páginas válidas y descarta valores inválidos", () => {
    expect(interpretarPagina("1")).toBe(1);
    expect(interpretarPagina("12")).toBe(12);
    expect(interpretarPagina(["3", "4"])).toBe(3);
    expect(interpretarPagina(undefined)).toBe(1);
    expect(interpretarPagina("0")).toBe(1);
    expect(interpretarPagina("-2")).toBe(1);
    expect(interpretarPagina("abc")).toBe(1);
    expect(interpretarPagina("1.5")).toBe(1);
  });

  it("calcula el rango de filas por página", () => {
    expect(rangoPagina(1, 20)).toEqual({ desde: 0, hasta: 19 });
    expect(rangoPagina(3, 20)).toEqual({ desde: 40, hasta: 59 });
  });

  it("calcula el total de páginas", () => {
    expect(calcularTotalPaginas(0, 20)).toBe(0);
    expect(calcularTotalPaginas(20, 20)).toBe(1);
    expect(calcularTotalPaginas(21, 20)).toBe(2);
    expect(calcularTotalPaginas(45, 20)).toBe(3);
    expect(calcularTotalPaginas(10, 0)).toBe(0);
  });
});
