import { parsearImporteACentavos } from "@/lib/validation/montos";

const formatoMoneda = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formatea un importe decimal proveniente de la base (`5200.00`) como moneda
 * argentina. Ante un valor ausente o inválido devuelve un guion.
 */
export function formatearMoneda(valor: string | null | undefined): string {
  if (!valor) return "—";

  const centavos = parsearImporteACentavos(valor);
  if (centavos === null) return "—";

  return formatearCentavosComoMoneda(centavos);
}

/** Formatea centavos enteros como moneda argentina. */
export function formatearCentavosComoMoneda(centavos: number): string {
  if (!Number.isSafeInteger(centavos)) return "—";

  const signo = centavos < 0 ? "-" : "";
  return `${signo}${formatoMoneda.format(Math.abs(centavos) / 100)}`;
}
