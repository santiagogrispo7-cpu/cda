import { describe, expect, it } from "vitest";
import { formatearPeriodo } from "./periodo";

describe("formatearPeriodo", () => {
  it("convierte YYYY-MM a MM/YYYY", () => {
    expect(formatearPeriodo("2026-12")).toBe("12/2026");
    expect(formatearPeriodo("2027-01")).toBe("01/2027");
  });

  it("devuelve valores inválidos o ausentes de forma segura", () => {
    expect(formatearPeriodo(null)).toBe("—");
    expect(formatearPeriodo("texto")).toBe("texto");
    expect(formatearPeriodo("2026-13")).toBe("2026-13");
  });
});
