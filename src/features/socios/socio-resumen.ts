import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { estadoMembresiaSchema, estadoSolicitudSchema } from "@/types/socios";

export const COLUMNAS_SOCIO_RESUMEN = "id, nombre, apellido, dni, estado, membresia_estado";

export const socioResumenSchema = z.object({
  id: z.string().min(1),
  nombre: z.string(),
  apellido: z.string(),
  dni: z.string(),
  estado: estadoSolicitudSchema,
  membresia_estado: estadoMembresiaSchema.nullable(),
});

export type SocioResumen = z.infer<typeof socioResumenSchema>;

export type ResultadoSocioResumen =
  | { ok: true; socio: SocioResumen }
  | { ok: false; motivo: "no_encontrado" | "error" };

export type ResultadoSociosResumen =
  | { ok: true; socios: Map<string, SocioResumen> }
  | { ok: false };

export type ResultadoIdsSocios = { ok: true; ids: string[] } | { ok: false };

export function nombreCompletoSocio(socio: Pick<SocioResumen, "nombre" | "apellido">): string {
  return `${socio.nombre} ${socio.apellido}`.trim();
}

function codigoErrorSeguro(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const codigo = (error as { code?: unknown }).code;
  return typeof codigo === "string" ? codigo : undefined;
}

export async function obtenerSocioResumenAdmin(
  supabase: SupabaseClient,
  id: string,
): Promise<ResultadoSocioResumen> {
  const { data, error } = await supabase
    .from("socios")
    .select(COLUMNAS_SOCIO_RESUMEN)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("No se pudo obtener el resumen del socio.", {
      codigo: codigoErrorSeguro(error),
    });
    return { ok: false, motivo: "error" };
  }

  if (!data) {
    return { ok: false, motivo: "no_encontrado" };
  }

  const parsed = socioResumenSchema.safeParse(data);
  if (!parsed.success) {
    console.error("El resumen del socio devolvió un formato inesperado.");
    return { ok: false, motivo: "error" };
  }

  return { ok: true, socio: parsed.data };
}

export async function obtenerSociosResumenPorIds(
  supabase: SupabaseClient,
  ids: readonly string[],
): Promise<ResultadoSociosResumen> {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return { ok: true, socios: new Map() };

  const { data, error } = await supabase
    .from("socios")
    .select(COLUMNAS_SOCIO_RESUMEN)
    .in("id", unicos);

  if (error) {
    console.error("No se pudieron obtener los socios del listado.", {
      codigo: codigoErrorSeguro(error),
    });
    return { ok: false };
  }

  const parsed = z.array(socioResumenSchema).safeParse(data ?? []);
  if (!parsed.success) {
    console.error("Los socios del listado devolvieron un formato inesperado.");
    return { ok: false };
  }

  return { ok: true, socios: new Map(parsed.data.map((socio) => [socio.id, socio])) };
}

/**
 * Busca identificadores de socios por nombre, apellido o DNI normalizado.
 * El texto debe venir previamente normalizado con `normalizarBusqueda`.
 */
export async function buscarIdsSociosPorTexto(
  supabase: SupabaseClient,
  texto: string,
  limite?: number,
): Promise<ResultadoIdsSocios> {
  if (!texto) return { ok: true, ids: [] };

  let consulta = supabase
    .from("socios")
    .select("id")
    .or(`nombre.ilike.%${texto}%,apellido.ilike.%${texto}%,dni.ilike.%${texto}%`);

  if (limite !== undefined) {
    consulta = consulta.limit(limite);
  }

  const { data, error } = await consulta;

  if (error) {
    console.error("No se pudieron buscar socios por texto.", {
      codigo: codigoErrorSeguro(error),
    });
    return { ok: false };
  }

  const parsed = z.array(z.object({ id: z.string().min(1) })).safeParse(data ?? []);
  if (!parsed.success) {
    console.error("La búsqueda de socios devolvió un formato inesperado.");
    return { ok: false };
  }

  return { ok: true, ids: parsed.data.map((socio) => socio.id) };
}
