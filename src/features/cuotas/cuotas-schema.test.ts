import { describe, expect, it } from "vitest";
import { MENSAJE_IDENTIFICADOR_INVALIDO } from "@/lib/validation/identificadores";
import { MENSAJE_IMPORTE_CERO, MENSAJE_IMPORTE_OBLIGATORIO } from "@/lib/validation/montos";
import { MENSAJE_PERIODO_INVALIDO } from "@/lib/validation/periodos";
import {
  configurarImporteCuotaSchema,
  consultarSaldosSocioSchema,
  generarCuotasMensualesSchema,
} from "./cuotas-schema";

const SOCIO_ID = "11111111-1111-4111-8111-111111111111";

describe("configurarImporteCuotaSchema", () => {
  it("normaliza el importe escrito con coma a centavos", () => {
    const result = configurarImporteCuotaSchema.safeParse({ importe: " 5200,50 " });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.importe).toBe(520_050);
    }
  });

  it("rechaza importe vacío o cero con mensajes en español", () => {
    const vacio = configurarImporteCuotaSchema.safeParse({ importe: " " });
    expect(vacio.success).toBe(false);
    if (!vacio.success) {
      expect(vacio.error.issues[0]?.path).toEqual(["importe"]);
      expect(vacio.error.issues[0]?.message).toBe(MENSAJE_IMPORTE_OBLIGATORIO);
    }

    const cero = configurarImporteCuotaSchema.safeParse({ importe: "0,00" });
    expect(cero.success).toBe(false);
    if (!cero.success) {
      expect(cero.error.issues[0]?.message).toBe(MENSAJE_IMPORTE_CERO);
    }
  });

  it("rechaza campos desconocidos", () => {
    const result = configurarImporteCuotaSchema.safeParse({
      importe: "5200",
      extra: true,
    });

    expect(result.success).toBe(false);
  });
});

describe("generarCuotasMensualesSchema", () => {
  it("recorta espacios del período válido", () => {
    const result = generarCuotasMensualesSchema.safeParse({ periodo: " 2027-01 " });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.periodo).toBe("2027-01");
    }
  });

  it("rechaza un período inválido", () => {
    const result = generarCuotasMensualesSchema.safeParse({ periodo: "2027-13" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["periodo"]);
      expect(result.error.issues[0]?.message).toBe(MENSAJE_PERIODO_INVALIDO);
    }
  });
});

describe("consultarSaldosSocioSchema", () => {
  it("acepta un socio UUID válido", () => {
    const result = consultarSaldosSocioSchema.safeParse({ socioId: SOCIO_ID });

    expect(result.success).toBe(true);
  });

  it("rechaza un identificador inválido", () => {
    const result = consultarSaldosSocioSchema.safeParse({ socioId: "no-es-uuid" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["socioId"]);
      expect(result.error.issues[0]?.message).toBe(MENSAJE_IDENTIFICADOR_INVALIDO);
    }
  });
});
