import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { normalizarBusqueda } from "@/features/socios/admin-socios";
import {
  buscarIdsSociosPorTexto,
  obtenerSociosResumenPorIds,
  type SocioResumen,
} from "@/features/socios/socio-resumen";
import {
  formatearCentavosAImporteDecimal,
  importeDecimalTablaSchema,
  parsearImporteACentavos,
} from "@/lib/validation/montos";
import { idUuidSchema } from "@/lib/validation/identificadores";
import { fechaISOOutputSchema } from "@/lib/validation/fechas";
import { calcularTotalPaginas, interpretarPagina, rangoPagina } from "@/lib/paginacion";
import {
  COLUMNAS_APLICACIONES_PAGO,
  COLUMNAS_EVENTOS_CUOTAS_PAGOS,
} from "@/features/cuotas/admin-cuotas";
import {
  estadoCuotaSchema,
  eventoCuotasPagosSchema,
  type CuotaSaldo,
  type EventoCuotasPagos,
} from "@/types/cuotas";
import {
  aplicacionPagoSchema,
  estadoPagoSchema,
  saldosSocioSchema,
  type AplicacionPago,
  type EstadoPago,
  type SaldosSocio,
} from "@/types/pagos";

export const PAGOS_POR_PAGINA = 20;

export const COLUMNAS_PAGO_ADMIN =
  "id, socio_id, importe, fecha_pago, observaciones, registrado_por, creado_en, anulado_en, anulado_por, motivo_anulacion";

export const ETIQUETAS_ESTADO_PAGO: Readonly<Record<EstadoPago, string>> = Object.freeze({
  activo: "Activo",
  anulado: "Anulado",
});

export type FiltrosPagos = {
  busqueda: string;
  estado: EstadoPago | null;
  socioId: string | null;
  pagina: number;
};

export type ParametrosBusquedaPagos = {
  q?: string | string[];
  estado?: string | string[];
  socioId?: string | string[];
  pagina?: string | string[];
};

export type PagoAdminResumen = {
  id: string;
  socioId: string;
  importe: string;
  fechaPago: string;
  observaciones: string | null;
  registradoPor: string;
  creadoEn: string;
  estado: EstadoPago;
  anuladoEn: string | null;
  anuladoPor: string | null;
  motivoAnulacion: string | null;
  importeAplicado: string;
  saldoDisponible: string;
  socio: SocioResumen;
};

export type ResultadoListadoPagos =
  | { ok: true; pagos: PagoAdminResumen[]; total: number; totalPaginas: number }
  | { ok: false };

export type CuotaReferenciaPago = {
  id: string;
  periodo: string;
  importe: string;
  fechaVencimiento: string;
  estado: "pendiente" | "pagada" | "vencida";
};

export type AplicacionPagoAdmin = AplicacionPago & {
  estado: "activa" | "revertida";
  cuota: CuotaReferenciaPago | null;
};

export type PagoAdminDetalle = {
  pago: PagoAdminResumen;
  aplicaciones: AplicacionPagoAdmin[];
  eventos: EventoCuotasPagos[];
};

export type ResultadoDetallePago =
  | { ok: true; detalle: PagoAdminDetalle }
  | { ok: false; motivo: "no_encontrado" | "error" };

export type ResultadoSociosBusqueda =
  | { ok: true; socios: SocioResumen[] }
  | { ok: false };

export type ResultadoSaldosSocioAdmin =
  | { ok: true; saldos: SaldosSocio }
  | { ok: false };

const pagoFilaSchema = z.object({
  id: z.string().min(1),
  socio_id: z.string().min(1),
  importe: importeDecimalTablaSchema,
  fecha_pago: fechaISOOutputSchema,
  observaciones: z.string().nullable(),
  registrado_por: z.string().min(1),
  creado_en: z.string(),
  anulado_en: z.string().nullable(),
  anulado_por: z.string().nullable(),
  motivo_anulacion: z.string().nullable(),
});

const aplicacionImporteSchema = z.object({
  pago_id: z.string().min(1),
  importe: importeDecimalTablaSchema,
});

const cuotaReferenciaSchema = z.object({
  id: z.string().min(1),
  periodo: z.string().min(1),
  importe: importeDecimalTablaSchema,
  fecha_vencimiento: fechaISOOutputSchema,
  estado: estadoCuotaSchema,
});

function primerValor(valor: string | string[] | undefined): string | undefined {
  return Array.isArray(valor) ? valor[0] : valor;
}

function codigoErrorSeguro(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const codigo = (error as { code?: unknown }).code;
  return typeof codigo === "string" ? codigo : undefined;
}

export function interpretarFiltrosPagos(params: ParametrosBusquedaPagos = {}): FiltrosPagos {
  const estado = estadoPagoSchema.safeParse(primerValor(params.estado));
  const socioId = idUuidSchema.safeParse(primerValor(params.socioId));

  return {
    busqueda: normalizarBusqueda(primerValor(params.q)),
    estado: estado.success ? estado.data : null,
    socioId: socioId.success ? socioId.data : null,
    pagina: interpretarPagina(params.pagina),
  };
}

export function construirUrlPagos(filtros: FiltrosPagos, pagina: number = filtros.pagina): string {
  const params = new URLSearchParams();
  if (filtros.busqueda) params.set("q", filtros.busqueda);
  if (filtros.estado) params.set("estado", filtros.estado);
  if (filtros.socioId) params.set("socioId", filtros.socioId);
  if (pagina > 1) params.set("pagina", String(pagina));

  const query = params.toString();
  return query ? `/admin/socios/pagos?${query}` : "/admin/socios/pagos";
}

export function etiquetaEstadoPago(estado: EstadoPago): string {
  return ETIQUETAS_ESTADO_PAGO[estado];
}

async function obtenerAplicadoPorPago(
  supabase: SupabaseClient,
  pagoIds: readonly string[],
): Promise<{ ok: true; aplicadoPorPago: Map<string, number> } | { ok: false }> {
  const aplicadoPorPago = new Map<string, number>();
  if (pagoIds.length === 0) return { ok: true, aplicadoPorPago };

  const { data, error } = await supabase
    .from("pago_aplicaciones")
    .select("pago_id, importe")
    .in("pago_id", [...pagoIds])
    .is("revertida_en", null);

  if (error) {
    console.error("No se pudieron obtener las aplicaciones activas de pagos.", {
      codigo: codigoErrorSeguro(error),
    });
    return { ok: false };
  }

  const parsed = z.array(aplicacionImporteSchema).safeParse(data ?? []);
  if (!parsed.success) {
    console.error("Las aplicaciones de pagos devolvieron un formato inesperado.");
    return { ok: false };
  }

  for (const fila of parsed.data) {
    const centavos = parsearImporteACentavos(fila.importe);
    if (centavos === null) {
      console.error("Una aplicación de pago devolvió un importe inválido.");
      return { ok: false };
    }
    aplicadoPorPago.set(fila.pago_id, (aplicadoPorPago.get(fila.pago_id) ?? 0) + centavos);
  }

  return { ok: true, aplicadoPorPago };
}

function construirPagoResumen(
  fila: z.infer<typeof pagoFilaSchema>,
  aplicadoCentavos: number,
  socio: SocioResumen,
): PagoAdminResumen {
  const importeCentavos = parsearImporteACentavos(fila.importe);
  if (importeCentavos === null) {
    throw new Error("Importe de pago inválido.");
  }

  const estado: EstadoPago = fila.anulado_en ? "anulado" : "activo";
  const aplicado = estado === "activo" ? Math.min(aplicadoCentavos, importeCentavos) : 0;
  const saldo = estado === "activo" ? Math.max(importeCentavos - aplicado, 0) : 0;

  return {
    id: fila.id,
    socioId: fila.socio_id,
    importe: fila.importe,
    fechaPago: fila.fecha_pago,
    observaciones: fila.observaciones,
    registradoPor: fila.registrado_por,
    creadoEn: fila.creado_en,
    estado,
    anuladoEn: fila.anulado_en,
    anuladoPor: fila.anulado_por,
    motivoAnulacion: fila.motivo_anulacion,
    importeAplicado: formatearCentavosAImporteDecimal(aplicado),
    saldoDisponible: formatearCentavosAImporteDecimal(saldo),
    socio,
  };
}

export async function listarPagosAdmin(
  supabase: SupabaseClient,
  filtros: FiltrosPagos,
): Promise<ResultadoListadoPagos> {
  let idsSociosFiltrados: string[] | null = null;

  if (filtros.busqueda) {
    const busqueda = await buscarIdsSociosPorTexto(supabase, filtros.busqueda);
    if (!busqueda.ok) return { ok: false };
    idsSociosFiltrados = busqueda.ids;
    if (idsSociosFiltrados.length === 0) {
      return { ok: true, pagos: [], total: 0, totalPaginas: 0 };
    }
  }

  let consulta = supabase.from("pagos").select(COLUMNAS_PAGO_ADMIN, { count: "exact" });

  if (filtros.estado === "activo") consulta = consulta.is("anulado_en", null);
  if (filtros.estado === "anulado") consulta = consulta.not("anulado_en", "is", null);
  if (filtros.socioId) consulta = consulta.eq("socio_id", filtros.socioId);
  if (idsSociosFiltrados) consulta = consulta.in("socio_id", idsSociosFiltrados);

  const { desde, hasta } = rangoPagina(filtros.pagina, PAGOS_POR_PAGINA);
  const { data, error, count } = await consulta
    .order("fecha_pago", { ascending: false })
    .order("creado_en", { ascending: false })
    .order("id", { ascending: false })
    .range(desde, hasta);

  if (error) {
    console.error("No se pudo obtener el listado de pagos.", {
      codigo: codigoErrorSeguro(error),
    });
    return { ok: false };
  }

  const parseadas = z.array(pagoFilaSchema).safeParse(data ?? []);
  if (!parseadas.success) {
    console.error("El listado de pagos devolvió filas con un formato inesperado.");
    return { ok: false };
  }

  const total = typeof count === "number" && count >= 0 ? count : parseadas.data.length;
  const totalPaginas = calcularTotalPaginas(total, PAGOS_POR_PAGINA);

  if (parseadas.data.length === 0) {
    return { ok: true, pagos: [], total, totalPaginas };
  }

  const socios = await obtenerSociosResumenPorIds(
    supabase,
    parseadas.data.map((pago) => pago.socio_id),
  );
  if (!socios.ok) return { ok: false };

  const aplicado = await obtenerAplicadoPorPago(
    supabase,
    parseadas.data.map((pago) => pago.id),
  );
  if (!aplicado.ok) return { ok: false };

  const pagos: PagoAdminResumen[] = [];
  for (const fila of parseadas.data) {
    const socio = socios.socios.get(fila.socio_id);
    if (!socio) {
      console.error("Un pago hace referencia a un socio inexistente.");
      return { ok: false };
    }

    try {
      pagos.push(construirPagoResumen(fila, aplicado.aplicadoPorPago.get(fila.id) ?? 0, socio));
    } catch {
      console.error("Un pago devolvió un importe inválido.");
      return { ok: false };
    }
  }

  return { ok: true, pagos, total, totalPaginas };
}

export async function obtenerPagoAdmin(
  supabase: SupabaseClient,
  id: string,
): Promise<ResultadoDetallePago> {
  const { data, error } = await supabase
    .from("pagos")
    .select(COLUMNAS_PAGO_ADMIN)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("No se pudo obtener el pago.", { codigo: codigoErrorSeguro(error) });
    return { ok: false, motivo: "error" };
  }

  if (!data) return { ok: false, motivo: "no_encontrado" };

  const pagoFila = pagoFilaSchema.safeParse(data);
  if (!pagoFila.success) {
    console.error("El pago devolvió un formato inesperado.");
    return { ok: false, motivo: "error" };
  }

  const socios = await obtenerSociosResumenPorIds(supabase, [pagoFila.data.socio_id]);
  if (!socios.ok) return { ok: false, motivo: "error" };

  const socio = socios.socios.get(pagoFila.data.socio_id);
  if (!socio) {
    console.error("El pago hace referencia a un socio inexistente.");
    return { ok: false, motivo: "error" };
  }

  const [aplicacionesRespuesta, eventosRespuesta] = await Promise.all([
    supabase
      .from("pago_aplicaciones")
      .select(COLUMNAS_APLICACIONES_PAGO)
      .eq("pago_id", id)
      .order("creado_en", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("cuotas_pagos_eventos")
      .select(COLUMNAS_EVENTOS_CUOTAS_PAGOS)
      .eq("pago_id", id)
      .order("creado_en", { ascending: false })
      .order("id", { ascending: false }),
  ]);

  if (aplicacionesRespuesta.error) {
    console.error("No se pudieron obtener las aplicaciones del pago.", {
      codigo: codigoErrorSeguro(aplicacionesRespuesta.error),
    });
    return { ok: false, motivo: "error" };
  }

  const aplicaciones = z.array(aplicacionPagoSchema).safeParse(aplicacionesRespuesta.data ?? []);
  if (!aplicaciones.success) {
    console.error("Las aplicaciones del pago devolvieron un formato inesperado.");
    return { ok: false, motivo: "error" };
  }

  if (eventosRespuesta.error) {
    console.error("No se pudo obtener el historial del pago.", {
      codigo: codigoErrorSeguro(eventosRespuesta.error),
    });
    return { ok: false, motivo: "error" };
  }

  const eventos = z.array(eventoCuotasPagosSchema).safeParse(eventosRespuesta.data ?? []);
  if (!eventos.success) {
    console.error("El historial del pago devolvió un formato inesperado.");
    return { ok: false, motivo: "error" };
  }

  let activoCentavos = 0;
  const cuotasPorId = new Map<string, CuotaReferenciaPago>();
  const cuotaIds = [...new Set(aplicaciones.data.map((aplicacion) => aplicacion.cuota_id))];

  if (cuotaIds.length > 0) {
    const cuotasRespuesta = await supabase
      .from("cuotas")
      .select("id, periodo, importe, fecha_vencimiento, estado")
      .in("id", cuotaIds);

    if (cuotasRespuesta.error) {
      console.error("No se pudieron obtener las cuotas del pago.", {
        codigo: codigoErrorSeguro(cuotasRespuesta.error),
      });
      return { ok: false, motivo: "error" };
    }

    const cuotas = z.array(cuotaReferenciaSchema).safeParse(cuotasRespuesta.data ?? []);
    if (!cuotas.success) {
      console.error("Las cuotas del pago devolvieron un formato inesperado.");
      return { ok: false, motivo: "error" };
    }

    for (const cuota of cuotas.data) {
      cuotasPorId.set(cuota.id, {
        id: cuota.id,
        periodo: cuota.periodo,
        importe: cuota.importe,
        fechaVencimiento: cuota.fecha_vencimiento,
        estado: cuota.estado,
      });
    }
  }

  for (const aplicacion of aplicaciones.data) {
    if (aplicacion.revertida_en !== null) continue;
    const centavos = parsearImporteACentavos(aplicacion.importe);
    if (centavos === null) {
      console.error("Una aplicación del pago devolvió un importe inválido.");
      return { ok: false, motivo: "error" };
    }
    activoCentavos += centavos;
  }

  let pagoResumen: PagoAdminResumen;
  try {
    pagoResumen = construirPagoResumen(pagoFila.data, activoCentavos, socio);
  } catch {
    console.error("El pago devolvió un importe inválido.");
    return { ok: false, motivo: "error" };
  }

  return {
    ok: true,
    detalle: {
      pago: pagoResumen,
      aplicaciones: aplicaciones.data.map((aplicacion) => ({
        ...aplicacion,
        estado: aplicacion.revertida_en ? "revertida" : "activa",
        cuota: cuotasPorId.get(aplicacion.cuota_id) ?? null,
      })),
      eventos: eventos.data,
    },
  };
}

/**
 * Busca socios por nombre, apellido o DNI para seleccionar en el registro de
 * pagos. Devuelve un máximo de 20 resultados ordenados por coincidencia.
 */
export async function buscarSociosParaPago(
  supabase: SupabaseClient,
  texto: string,
): Promise<ResultadoSociosBusqueda> {
  if (!texto) return { ok: true, socios: [] };

  const ids = await buscarIdsSociosPorTexto(supabase, texto, 20);
  if (!ids.ok) return { ok: false };
  if (ids.ids.length === 0) return { ok: true, socios: [] };

  const resumenes = await obtenerSociosResumenPorIds(supabase, ids.ids);
  if (!resumenes.ok) return { ok: false };

  const socios: SocioResumen[] = [];
  for (const id of ids.ids) {
    const socio = resumenes.socios.get(id);
    if (socio) socios.push(socio);
  }

  return { ok: true, socios };
}

/**
 * Consulta los saldos de un socio mediante la RPC existente
 * `consultar_saldos_socio`, sin duplicar reglas de cálculo en la UI.
 */
export async function consultarSaldosSocioAdmin(
  supabase: SupabaseClient,
  socioId: string,
): Promise<ResultadoSaldosSocioAdmin> {
  let data: unknown;
  let error: unknown;

  try {
    const resultado = await supabase.rpc("consultar_saldos_socio", {
      p_socio_id: socioId,
    });
    data = resultado.data;
    error = resultado.error;
  } catch {
    console.error("Error inesperado al consultar los saldos del socio.");
    return { ok: false };
  }

  if (error) {
    console.error("No se pudieron consultar los saldos del socio.", {
      codigo: codigoErrorSeguro(error),
    });
    return { ok: false };
  }

  const parsed = saldosSocioSchema.safeParse(data);
  if (!parsed.success || parsed.data.socio_id !== socioId) {
    console.error("La consulta de saldos devolvió un formato inesperado.");
    return { ok: false };
  }

  return { ok: true, saldos: parsed.data };
}

export type { CuotaSaldo };
