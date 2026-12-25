import { PERIODO_MENSUAL_PATTERN } from "@/lib/validation/periodos";

/** Convierte un período `YYYY-MM` en `MM/YYYY` para mostrar en la interfaz. */
export function formatearPeriodo(periodo: string | null | undefined): string {
  if (!periodo) return "—";

  const coincidencia = PERIODO_MENSUAL_PATTERN.exec(periodo);
  if (!coincidencia) return periodo;

  return `${coincidencia[2]}/${coincidencia[1]}`;
}
