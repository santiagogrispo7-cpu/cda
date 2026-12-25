import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { idSocioSchema, SOCIO_ID_PATTERN } from "./socio-id";
import {
  ESTADOS_MEMBRESIA,
  estadoMembresiaSchema,
  estadoSolicitudSchema,
  socioMembresiaEventoSchema,
  type EstadoMembresia,
  type EstadoSolicitud,
  type SocioMembresiaEvento,
} from "@/types/socios";

export { ESTADOS_MEMBRESIA, estadoMembresiaSchema };
export type { EstadoMembresia };

/**
 * Etiquetas de presentación del estado de solicitud. Es el único estado que
 * persiste en `public.socios.estado` (enum `public.estado_solicitud`).
 */
export const ETIQUETAS_ESTADO_SOLICITUD: Readonly<Record<EstadoSolicitud, string>> = Object.freeze({
  pendiente: "Pendiente",
  aprobada: "Aprobada",
  rechazada: "Rechazada",
  expirada: "Expirada",
});

/** Etiquetas del estado de membresía (`public.socios.membresia_estado`). */
export const ETIQUETAS_ESTADO_MEMBRESIA: Readonly<Record<EstadoMembresia, string>> = Object.freeze({
  activa: "Activa",
  inactiva: "Inactiva",
  baja: "Baja",
});

/** Se muestra cuando la solicitud todavía no tiene una membresía asignada. */
export const SIN_MEMBRESIA = "Sin membresía";

export const COLUMNAS_LISTADO_SOCIOS =
  "id, nombre, apellido, dni, estado, membresia_estado, created_at";

export const COLUMNAS_DETALLE_SOCIO =
  "id, nombre, apellido, dni, fecha_nacimiento, telefono, email, rol, estado, membresia_estado, membresia_actualizada_en, membresia_actualizada_por, motivo_rechazo, revisado_en, confirmado_en, expira_en, created_at, updated_at";

export const COLUMNAS_HISTORIAL_MEMBRESIA =
  "id, estado_anterior, estado_nuevo, actor_user_id, actor_tipo, motivo, creado_en";

export { idSocioSchema, SOCIO_ID_PATTERN };

export const socioListadoSchema = z.object({
  id: z.string().min(1),
  nombre: z.string(),
  apellido: z.string(),
  dni: z.string(),
  estado: estadoSolicitudSchema,
  membresia_estado: estadoMembresiaSchema.nullable(),
  created_at: z.string(),
});

export type SocioListado = z.infer<typeof socioListadoSchema>;

export const socioDetalleSchema = z.object({
  id: z.string().min(1),
  nombre: z.string(),
  apellido: z.string(),
  dni: z.string(),
  fecha_nacimiento: z.string(),
  telefono: z.string(),
  email: z.string(),
  rol: z.enum(["socio", "admin", "contadora", "secretaria"]),
  estado: estadoSolicitudSchema,
  membresia_estado: estadoMembresiaSchema.nullable(),
  membresia_actualizada_en: z.string().nullable(),
  membresia_actualizada_por: z.string().nullable(),
  motivo_rechazo: z.string().nullable(),
  revisado_en: z.string().nullable(),
  confirmado_en: z.string().nullable(),
  expira_en: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type SocioDetalle = z.infer<typeof socioDetalleSchema>;

export type FiltrosSocios = {
  busqueda: string;
  solicitud: EstadoSolicitud | null;
  membresia: EstadoMembresia | null;
};

export type ParametrosBusquedaSocios = {
  q?: string | string[];
  solicitud?: string | string[];
  membresia?: string | string[];
};

export type ResultadoListadoSocios =
  | { ok: true; socios: SocioListado[] }
  | { ok: false };

export type ResultadoDetalleSocio =
  | { ok: true; socio: SocioDetalle }
  | { ok: false; motivo: "no_encontrado" | "error" };

export type ResultadoHistorialMembresia =
  | { ok: true; eventos: SocioMembresiaEvento[] }
  | { ok: false };

export function etiquetaEstadoMembresia(estado: EstadoMembresia | null): string {
  return estado ? ETIQUETAS_ESTADO_MEMBRESIA[estado] : SIN_MEMBRESIA;
}

/**
 * Estados a los que puede pasar una membresía existente. Cualquier cambio de
 * estado distinto está permitido; el mismo estado se rechaza en base y en UI.
 */
export function estadosMembresiaDisponibles(actual: EstadoMembresia | null): EstadoMembresia[] {
  if (!actual) return [];
  return ESTADOS_MEMBRESIA.filter((estado) => estado !== actual);
}

const MAX_LARGO_BUSQUEDA = 60;
const CARACTERES_NO_PERMITIDOS = /[^0-9A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s.-]/g;

function primerValor(valor: string | string[] | undefined): string | undefined {
  return Array.isArray(valor) ? valor[0] : valor;
}

/**
 * Normaliza el término de búsqueda antes de armar el filtro PostgREST:
 * quita separadores reservados (`,`, `(`, `)`, `%`, comillas), colapsa
 * espacios y limita el largo. Si el texto parece un DNI con puntos o guiones,
 * lo reduce a dígitos.
 */
export function normalizarBusqueda(valor: string | null | undefined): string {
  if (typeof valor !== "string") return "";

  const limpio = valor
    .normalize("NFC")
    .replace(CARACTERES_NO_PERMITIDOS, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LARGO_BUSQUEDA);

  if (/^[\d.\-\s]+$/.test(limpio)) {
    return limpio.replace(/\D/g, "").slice(0, MAX_LARGO_BUSQUEDA);
  }

  return limpio;
}

export function interpretarFiltrosSocios(params: ParametrosBusquedaSocios = {}): FiltrosSocios {
  const solicitudRaw = primerValor(params.solicitud);
  const membresiaRaw = primerValor(params.membresia);
  const solicitud = estadoSolicitudSchema.safeParse(solicitudRaw);
  const membresia = estadoMembresiaSchema.safeParse(membresiaRaw);

  return {
    busqueda: normalizarBusqueda(primerValor(params.q)),
    solicitud: solicitud.success ? solicitud.data : null,
    membresia: membresia.success ? membresia.data : null,
  };
}

function codigoErrorSeguro(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;

  const codigo = (error as { code?: unknown }).code;
  return typeof codigo === "string" ? codigo : undefined;
}

export async function listarSociosAdmin(
  supabase: SupabaseClient,
  filtros: FiltrosSocios,
): Promise<ResultadoListadoSocios> {
  let consulta = supabase.from("socios").select(COLUMNAS_LISTADO_SOCIOS);

  if (filtros.solicitud) {
    consulta = consulta.eq("estado", filtros.solicitud);
  }

  if (filtros.membresia) {
    consulta = consulta.eq("membresia_estado", filtros.membresia);
  }

  if (filtros.busqueda) {
    const patron = filtros.busqueda;
    consulta = consulta.or(
      `nombre.ilike.%${patron}%,apellido.ilike.%${patron}%,dni.ilike.%${patron}%`,
    );
  }

  const { data, error } = await consulta.order("created_at", { ascending: false });

  if (error) {
    console.error("No se pudo obtener el listado de socios.", {
      codigo: codigoErrorSeguro(error),
    });
    return { ok: false };
  }

  const parsed = z.array(socioListadoSchema).safeParse(data ?? []);
  if (!parsed.success) {
    console.error("El listado de socios devolvió filas con un formato inesperado.");
    return { ok: false };
  }

  return { ok: true, socios: parsed.data };
}

export async function obtenerSocioAdmin(
  supabase: SupabaseClient,
  id: string,
): Promise<ResultadoDetalleSocio> {
  const { data, error } = await supabase
    .from("socios")
    .select(COLUMNAS_DETALLE_SOCIO)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("No se pudo obtener la ficha del socio.", {
      codigo: codigoErrorSeguro(error),
    });
    return { ok: false, motivo: "error" };
  }

  if (!data) {
    return { ok: false, motivo: "no_encontrado" };
  }

  const parsed = socioDetalleSchema.safeParse(data);
  if (!parsed.success) {
    console.error("La ficha del socio devolvió un formato inesperado.");
    return { ok: false, motivo: "error" };
  }

  return { ok: true, socio: parsed.data };
}

export async function obtenerHistorialMembresia(
  supabase: SupabaseClient,
  socioId: string,
): Promise<ResultadoHistorialMembresia> {
  const { data, error } = await supabase
    .from("socios_membresia_eventos")
    .select(COLUMNAS_HISTORIAL_MEMBRESIA)
    .eq("socio_id", socioId)
    .order("creado_en", { ascending: false })
    .order("id", { ascending: false });

  if (error) {
    console.error("No se pudo obtener el historial de membresía.", {
      codigo: codigoErrorSeguro(error),
    });
    return { ok: false };
  }

  const parsed = z.array(socioMembresiaEventoSchema).safeParse(data ?? []);
  if (!parsed.success) {
    console.error("El historial de membresía devolvió filas con un formato inesperado.");
    return { ok: false };
  }

  return { ok: true, eventos: parsed.data };
}
