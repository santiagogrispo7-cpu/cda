import { describe, expect, it } from "vitest";
import { MENSAJE_IDENTIFICADOR_INVALIDO, idRegistroSchema, idUuidSchema } from "./identificadores";
import { MENSAJE_PERIODO_INVALIDO, periodoSchema } from "./periodos";

describe("períodos mensuales", () => {
  it("acepta YYYY-MM válido y recorta espacios", () => {
    const result = periodoSchema.safeParse(" 2026-12 ");

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toBe("2026-12");
    }
  });

  it.each(["2026-13", "2026-00", "2026-1", "1999-12", "2026-12-01", "diciembre 2026", ""])(
    "rechaza %j con mensaje en español",
    (periodo) => {
      const result = periodoSchema.safeParse(periodo);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.message).toBe(MENSAJE_PERIODO_INVALIDO);
      }
    },
  );
});

describe("identificadores", () => {
  const UUID = "11111111-1111-4111-8111-111111111111";

  it("acepta UUID válidos y los recorta", () => {
    const result = idUuidSchema.safeParse(` ${UUID} `);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toBe(UUID);
    }
  });

  it.each([
    "",
    "no-es-uuid",
    "11111111-1111-0111-8111-111111111111",
    "11111111-1111-4111-7111-111111111111",
    "11111111111141118111111111111111",
  ])("rechaza el UUID inválido %j", (valor) => {
    const result = idUuidSchema.safeParse(valor);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(MENSAJE_IDENTIFICADOR_INVALIDO);
    }
  });

  it("idRegistroSchema acepta identificadores numéricos positivos como texto o número", () => {
    expect(idRegistroSchema.safeParse(1).success).toBe(true);
    expect(idRegistroSchema.safeParse("123").success).toBe(true);
    expect(idRegistroSchema.safeParse(0).success).toBe(false);
    expect(idRegistroSchema.safeParse(-1).success).toBe(false);
    expect(idRegistroSchema.safeParse("0123").success).toBe(false);
    expect(idRegistroSchema.safeParse("abc").success).toBe(false);
  });
});
