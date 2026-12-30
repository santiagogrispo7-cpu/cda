export const ZONA_HORARIA_CLUB = "America/Argentina/Buenos_Aires";

const formatoFecha = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: ZONA_HORARIA_CLUB,
});

const formatoFechaClub = new Intl.DateTimeFormat("en-US", {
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

const formatoFechaHoraClub = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: ZONA_HORARIA_CLUB,
});

const FECHA_SIMPLE = /^(\d{4})-(\d{2})-(\d{2})$/;
const FECHA_HORA_LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

function partesEnHoraClub(fecha: Date): Record<string, string> {
  const partes: Record<string, string> = {};
  for (const parte of formatoFechaHoraClub.formatToParts(fecha)) {
    if (parte.type !== "literal") {
      partes[parte.type] = parte.value;
    }
  }
  return partes;
}

/**
 * Diferencia en minutos entre la hora del club y UTC para un instante dado.
 * Se calcula con `Intl` para no depender de la zona horaria del servidor.
 */
function minutosOffsetClub(fecha: Date): number {
  const partes = partesEnHoraClub(fecha);
  const comoUtc = Date.UTC(
    Number(partes.year),
    Number(partes.month) - 1,
    Number(partes.day),
    Number(partes.hour),
    Number(partes.minute),
    0,
    0,
  );
  return Math.round((comoUtc - fecha.getTime()) / 60000);
}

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

/**
 * Fecha calendario actual en la zona horaria del club (`YYYY-MM-DD`).
 * Se usa para validar fechas de pago antes de enviarlas a la base.
 */
export function fechaActualClubISO(ahora: Date = new Date()): string {
  const partes = formatoFechaClub.formatToParts(ahora);
  const anio = partes.find((parte) => parte.type === "year")?.value;
  const mes = partes.find((parte) => parte.type === "month")?.value;
  const dia = partes.find((parte) => parte.type === "day")?.value;

  if (!anio || !mes || !dia) {
    throw new Error("No se pudo determinar la fecha actual del club.");
  }

  return `${anio}-${mes}-${dia}`;
}

export function formatearFechaHora(valor: string | null | undefined): string {
  if (!valor) return "—";

  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return valor;

  return formatoFechaHora.format(fecha);
}

/**
 * Convierte un valor de `<input type="datetime-local">` interpretado en la hora
 * del club (`America/Argentina/Buenos_Aires`) al timestamp ISO en UTC.
 * Devuelve `null` si el formato o la fecha calendario no son válidos.
 */
export function fechaHoraLocalClubAIso(valor: string | null | undefined): string | null {
  if (!valor) return null;

  const coincidencia = FECHA_HORA_LOCAL.exec(valor.trim());
  if (!coincidencia) return null;

  const anio = Number(coincidencia[1]);
  const mes = Number(coincidencia[2]);
  const dia = Number(coincidencia[3]);
  const hora = Number(coincidencia[4]);
  const minuto = Number(coincidencia[5]);

  if (
    mes < 1 ||
    mes > 12 ||
    dia < 1 ||
    dia > 31 ||
    hora < 0 ||
    hora > 23 ||
    minuto < 0 ||
    minuto > 59
  ) {
    return null;
  }

  const fechaCalendario = new Date(Date.UTC(anio, mes - 1, dia));
  if (
    fechaCalendario.getUTCFullYear() !== anio ||
    fechaCalendario.getUTCMonth() !== mes - 1 ||
    fechaCalendario.getUTCDate() !== dia
  ) {
    return null;
  }

  const objetivoUtc = Date.UTC(anio, mes - 1, dia, hora, minuto, 0, 0);
  let utc = objetivoUtc;
  for (let intento = 0; intento < 3; intento += 1) {
    const ajustado = objetivoUtc - minutosOffsetClub(new Date(utc)) * 60000;
    if (ajustado === utc) break;
    utc = ajustado;
  }

  return new Date(utc).toISOString();
}

/**
 * Convierte un timestamp ISO a un valor para `<input type="datetime-local">`
 * en la hora del club (`YYYY-MM-DDTHH:mm`). Devuelve cadena vacía si el valor
 * está ausente o es inválido.
 */
export function isoAFechaHoraLocalClub(valor: string | null | undefined): string {
  if (!valor) return "";

  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return "";

  const partes = partesEnHoraClub(fecha);
  return `${partes.year}-${partes.month}-${partes.day}T${partes.hour}:${partes.minute}`;
}
