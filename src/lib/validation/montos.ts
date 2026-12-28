import { z } from "zod";

/** Máximo admitido por PostgreSQL `numeric(12,2)`: 9.999.999.999,99. */
export const IMPORTE_MAXIMO_CENTAVOS = 999_999_999_999;

export const MENSAJE_IMPORTE_OBLIGATORIO = "Ingresá un importe.";
export const MENSAJE_IMPORTE_INVALIDO =
  "El importe debe ser un número positivo con hasta dos decimales.";
export const MENSAJE_IMPORTE_CERO = "El importe debe ser mayor a cero.";
export const MENSAJE_IMPORTE_MAXIMO = "El importe supera el máximo permitido.";

const IMPORTE_INPUT_PATTERN = /^(\d{1,12})(?:[.,](\d{1,2}))?$/;

/**
 * Convierte un importe escrito por una persona a centavos enteros, sin usar
 * aritmética de punto flotante. Acepta coma o punto como separador decimal y
 * hasta dos decimales. Devuelve `null` si el formato no es válido.
 */
export function parsearImporteACentavos(valor: string): number | null {
  const coincidencia = IMPORTE_INPUT_PATTERN.exec(valor.trim());
  if (!coincidencia) return null;

  const enteros = Number(coincidencia[1]);
  if (!Number.isSafeInteger(enteros)) return null;

  const decimales = (coincidencia[2] ?? "").padEnd(2, "0");
  const centavos = enteros * 100 + Number(decimales);

  return Number.isSafeInteger(centavos) ? centavos : null;
}

/**
 * Formatea centavos enteros como texto decimal con dos decimales (`1234.56`),
 * que es el formato usado por las respuestas JSON de PostgreSQL.
 */
export function formatearCentavosAImporteDecimal(centavos: number): string {
  if (!Number.isSafeInteger(centavos) || centavos < 0) {
    throw new RangeError("Los centavos deben ser un entero no negativo.");
  }

  const enteros = Math.trunc(centavos / 100);
  const resto = centavos % 100;
  return `${enteros}.${String(resto).padStart(2, "0")}`;
}

/**
 * Prepara un importe para enviarlo como número JSON a una RPC `numeric`.
 * La representación decimal se construye primero a partir de centavos enteros.
 */
export function centavosAImporteNumericoRpc(centavos: number): number {
  if (!Number.isSafeInteger(centavos) || centavos < 0) {
    throw new RangeError("Los centavos deben ser un entero no negativo.");
  }

  return Number(formatearCentavosAImporteDecimal(centavos));
}

const IMPORTE_DECIMAL_CANONICO_PATTERN = /^(0|[1-9]\d*)\.\d{2}$/;

/** Importe decimal de solo lectura que devuelven las RPC (`0.00`, `5200.00`). */
export const importeDecimalSchema = z
  .string({ error: "El importe es inválido." })
  .regex(IMPORTE_DECIMAL_CANONICO_PATTERN, "El importe es inválido.");

/**
 * Importe leído de una columna `numeric` de PostgreSQL.
 *
 * Las RPC serializan los importes como texto canónico (`"5200.00"`), pero
 * PostgREST devuelve las columnas `numeric` de las tablas como número JSON
 * (`5200`). Este schema acepta ambos formatos y normaliza siempre a texto
 * decimal canónico con dos decimales (`"5200.00"`).
 */
export const importeDecimalTablaSchema = z
  .union([importeDecimalSchema, z.number()], { error: "El importe es inválido." })
  .transform((valor, ctx) => {
    const centavos =
      typeof valor === "number"
        ? Number.isFinite(valor) && valor >= 0
          ? parsearImporteACentavos(String(valor))
          : null
        : parsearImporteACentavos(valor);

    if (centavos === null || centavos > IMPORTE_MAXIMO_CENTAVOS) {
      ctx.addIssue({ code: "custom", message: "El importe es inválido." });
      return z.NEVER;
    }

    return formatearCentavosAImporteDecimal(centavos);
  });

/** Importe recibido desde formularios o servicios; se normaliza a centavos. */
export const importeMonetarioInputSchema = z
  .string({ error: MENSAJE_IMPORTE_INVALIDO })
  .trim()
  .min(1, MENSAJE_IMPORTE_OBLIGATORIO)
  .transform((valor, ctx) => {
    const centavos = parsearImporteACentavos(valor);
    if (centavos === null) {
      ctx.addIssue({ code: "custom", message: MENSAJE_IMPORTE_INVALIDO });
      return z.NEVER;
    }

    if (centavos <= 0) {
      ctx.addIssue({ code: "custom", message: MENSAJE_IMPORTE_CERO });
      return z.NEVER;
    }

    if (centavos > IMPORTE_MAXIMO_CENTAVOS) {
      ctx.addIssue({ code: "custom", message: MENSAJE_IMPORTE_MAXIMO });
      return z.NEVER;
    }

    return centavos;
  });
