const ZONA_HORARIA_CLUB = "America/Argentina/Buenos_Aires";

const formatoFecha = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: ZONA_HORARIA_CLUB,
});

const formatoFechaHora = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: ZONA_HORARIA_CLUB,
});

const FECHA_SIMPLE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Formatea una fecha `YYYY-MM-DD` (sin hora) o un timestamp ISO en `es-AR`.
 * Las fechas sin hora se muestran tal cual para evitar corrimientos por zona
 * horaria; los timestamps se interpretan en la hora del club.
 */
export function formatearFecha(valor: string | null | undefined): string {
  if (!valor) return "—";

  const fechaSimple = FECHA_SIMPLE.exec(valor);
  if (fechaSimple) {
    return `${fechaSimple[3]}/${fechaSimple[2]}/${fechaSimple[1]}`;
  }

  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return valor;

  return formatoFecha.format(fecha);
}

export function formatearFechaHora(valor: string | null | undefined): string {
  if (!valor) return "—";

  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return valor;

  return formatoFechaHora.format(fecha);
}
