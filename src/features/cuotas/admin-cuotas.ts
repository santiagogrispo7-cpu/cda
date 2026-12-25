import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { formatearMoneda } from "@/lib/formatting/moneda";
import { formatearPeriodo } from "@/lib/formatting/periodo";
import { fechaActualClubISO, formatearFecha } from "@/lib/formatting/fecha";
import { calcularTotalPaginas, interpretarPagina, rangoPagina } from "@/lib/paginacion";
import { idUuidSchema } from "@/lib/validation/identificadores";
import {
  formatearCentavosAImporteDecimal,
  importeDecimalSchema,
  parsearImporteACentavos,
} from "@/lib/validation/montos";
import { periodoSchema } from "@/lib/validation/periodos";
import {
  configuracionCuotaSchema,
  cuotaSchema,
  estadoCuotaSchema,
  eventoCuotasPagosSchema,
  tipoEventoCuotasPagosSchema,
  type ConfiguracionCuota,
  type Cuota,
  type EstadoCuota,
  type EventoCuotasPagos,
  type TipoEventoCuotasPagos,
} from "@/types/cuotas";
import { aplicacionPagoSchema, type AplicacionPago, type EstadoPago } from "@/types/pagos";
import { normalizarBusqueda } from "@/features/socios/admin-socios";
import {
  buscarIdsSociosPorTexto,
  obtenerSocioResumenAdmin,
  obtenerSociosResumenPorIds,
  type SocioResumen,
} from "@/features/socios/socio-resumen";
import { calcularEstadoCuota } from "./calculo-cuota";

export const CUOTAS_POR_PAGINA = 20;

export const COLUMNAS_CUOTA_ADMIN =
  "id, socio_id, periodo, importe, fecha_vencimiento, fecha_gracia_hasta, estado, creada_en, actualizada_en";

export const COLUMNAS_APLICACIONES_PAGO =
  "id, pago_id, cuota_id, importe, aplicado_por, creado_en, revertida_en, revertida_por, motivo_reversion";

export const COLUMNAS_EVENTOS_CUOTAS_PAGOS =
  "id, socio_id, cuota_id, pago_id, aplicacion_id, tipo_evento, actor_user_id, actor_tipo, motivo, detalle, creado_en";

export const COLUMNAS_CONFIGURACION_CUOTA =
  "importe_mensual, actualizado_en, actualizado_por";

export const ETIQUETAS_ESTADO_CUOTA: Readonly<Record<EstadoCuota, string>> = Object.freeze({
  pendiente: "Pendiente",
  parcial: "Parcial",
  pagada: "Pagada",
  vencida: "Vencida",
});

export const ETIQUETAS_EVENTO_CUOTAS_PAGOS: Readonly<Record<TipoEventoCuotasPagos, string>> = Object.freeze({
  configuracion_importe_actualizada: "Importe mensual actualizado",
  cuota_generada: "Cuota generada",
  cuota_vencida: "Cuota marcada como vencida",
  pago_registrado: "Pago registrado",
  pago_aplicado: "Pago aplicado",
  pago_anulado: "Pago anulado",
  aplicacion_revertida: "Aplicación revertida",
});

export type FiltrosCuotas = {
  periodo: string | null;
  estado: EstadoCuota | null;
  socioId: string | null;
  busqueda: string;
  pagina: number;
};

export type ParametrosBusquedaCuotas = {
  periodo?: string | string[];
  estado?: string | string[];
  socioId?: string | string[];
  q?: string | string[];
  pagina?: string | string[];
};

export type CuotaAdminResumen = {
  id: string;
  socioId: string;
  periodo: string;
  importe: string;
  pagado: string;
  saldo: string;
  fechaVencimiento: string;
  fechaGraciaHasta: string;
  estado: EstadoCuota;
  creadaEn: string;
  actualizadaEn: string;
  socio: SocioResumen;
};

export type ResultadoListadoCuotas =
  | { ok: true; cuotas: CuotaAdminResumen[]; total: number; totalPaginas: number }
  | { ok: false };

export type PagoReferenciaCuota = {
  id: string;
  importe: string;
  fechaPago: string;
  estado: EstadoPago;
};

export type AplicacionCuotaAdmin = AplicacionPago & {
  estado: "activa" | "revertida";
  pago: PagoReferenciaCuota | null;
};

export type CuotaAdminDetalle = {
  cuota: Omit<CuotaAdminResumen, "socio">;
  socio: SocioResumen;
  aplicaciones: AplicacionCuotaAdmin[];
  eventos: EventoCuotasPagos[];
};

export type ResultadoDetalleCuota =
  | { ok: true; detalle: CuotaAdminDetalle }
  | { ok: false; motivo: "no_encontrado" | "error" };

export type ConfiguracionCuotaAdmin = {
  importe_mensual: string;
  actualizado_en: string;
  actualizado_por: string | null;
};

export type ResultadoConfiguracionCuotaAdmin =
  | { ok: true; configuracion: ConfiguracionCuotaAdmin | null }
  | { ok: false };

const aplicacionCuotaFilaSchema = z.object({
  cuota_id: z.string().min(1),
  importe: importeDecimalSchema,
});

const pagoReferenciaSchema = z.object({
  id: z.string().min(1),
  importe: importeDecimalSchema,
  fecha_pago: z.string().min(1),
  anulado_en: z.string().nullable(),
});

const configuracionCuotaAdminSchema = z.object({
  importe_mensual: z
    .union([z.string(), z.number()])
    .refine(
      (val) => {
        if (typeof val === "number") return true;
        if (typeof val === "string") return /^\d+(\.\d{1,2})?$/.test(val);
        return false;
      },
      "El importe mensual debe ser un número decimal positivo"
    ),
  actualizado_en: z
    .union([z.string(), z.number()])
    .transform((val) => (typeof val === "number" ? new Date(val).toISOString() : String(val))),
  actualizado_por: z
    .union([z.string(), z.number()])
    .nullable()
    .refine(
      (val) =>
        val === null || (typeof val === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)),
      "El usuario actualizador debe ser un UUID válido o nulo"
    ),
});
  
function primerValor(valor: string | string[] | undefined): string | undefined {
  return Array.isArray(valor) ? valor[0] : valor;
}

function codigoErrorSeguro(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const codigo = (error as { code?: unknown }).code;
  return typeof codigo === "string" ? codigo : undefined;
}

export function interpretarFiltrosCuotas(params: ParametrosBusquedaCuotas = {}): FiltrosCuotas {
  const periodo = periodoSchema.safeParse(primerValor(params.periodo));
  const estado = estadoCuotaSchema.safeParse(primerValor(params.estado));
  const socioId = idUuidSchema.safeParse(primerValor(params.socioId));

  return {
    periodo: periodo.success ? periodo.data : null,
    estado: estado.success ? estado.data : null,
    socioId: socioId.success ? socioId.data : null,
    busqueda: normalizarBusqueda(primerValor(params.q)),
    pagina: interpretarPagina(params.pagina),
  };
}

export function construirUrlCuotas(filtros: FiltrosCuotas, pagina: number = filtros.pagina): string {
  const params = new URLSearchParams();
  if (filtros.busqueda) params.set("q", filtros.busqueda);
  if (filtros.periodo) params.set("periodo", filtros.periodo);
  if (filtros.estado) params.set("estado", filtros.estado);
  if (filtros.socioId) params.set("socioId", filtros.socioId);
  if (pagina > 1) params.set("pagina", String(pagina));

  const query = params.toString();
  return query ? `/admin/socios/cuotas?${query}` : "/admin/socios/cuotas";
}

export function etiquetaEstadoCuota(estado: EstadoCuota): string {
  return ETIQUETAS_ESTADO_CUOTA[estado];
}

export function responsableAdministrativo(
  actorTipo: "admin" | "sistema" | "sistema" | null,
  actorUserId: string | null,
): string {
  if (actorTipo === "sistema") return "Sistema";
  return actorUserId ? `Administrador (${actorUserId})` : "Administrador";
}

function textoDetalle(detalle: Record<string, unknown>, campo: string): string | null {
  const valor = detalle[campo];
  return typeof valor === "string" ? valor : null;
}

/** Describe un evento de auditoría de cuotas/pagos con sus datos relevantes. */
export function descripcionEventoCuotasPagos(evento: EventoCuotasPagos): string {
  const detalle = evento.detalle;

  switch (evento.tipo_evento) {
    case "configuracion_importe_actualizada": {
      const nuevo = formatearMoneda(textoDetalle(detalle, "importe_nuevo"));
      const anterior = textoDetalle(detalle, "importe_anterior");
      return anterior
        ? `Importe mensual actualizado de ${formatearMoneda(anterior)} a ${nuevo}.`
        : `Importe mensual actualizado a ${nuevo}.`;
    }
    case "cuota_generada": {
      const periodo = formatearPeriodo(textoDetalle(detalle, "periodo"));
      const importe = formatearMoneda(textoDetalle(detalle, "importe"));
      return `Cuota de ${periodo} generada por ${importe}.`;
    }
    case "cuota_vencida": {
      const periodo = formatearPeriodo(textoDetalle(detalle, "periodo"));
      return `Cuota de ${periodo} marcada como vencida.`;
    }
    case "pago_registrado": {
      const importe = formatearMoneda(textoDetalle(detalle, "importe"));
      const fecha = formatearFecha(textoDetalle(detalle, "fecha_pago"));
      return `Pago registrado por ${importe} con fecha ${fecha}.`;
    }
    case "pago_aplicado": {
      const importe = formatearMoneda(textoDetalle(detalle, "importe_aplicado"));
      const estadoNuevo = textoDetalle(detalle, "cuota_estado_nuevo");
      const estado = estadoCuotaSchema.safeParse(estadoNuevo);
      return estado.success
        ? `Pago aplicado por ${importe}. La cuota quedó ${ETIQUETAS_ESTADO_CUOTA[estado.data].toLowerCase()}.`
        : `Pago aplicado por ${importe}.`;
    }
    case "pago_anulado": {
      const importe = formatearMoneda(textoDetalle(detalle, "importe"));
      return `Pago anulado por ${importe}.`;
    }
    case "aplicacion_revertida": {
      const importe = formatearMoneda(textoDetalle(detalle, "importe_revertido"));
      return `Aplicación revertida por ${importe}.`;
    }
  }
}

function parsearImporteDecimal(valor: string): number | null {
  return parsearImporteACentavos(valor);
}

async function obtenerAplicacionesActivasPorCuota(
  supabase: SupabaseClient,
  cuotaIds: readonly string[],
): Promise<{ ok: true; pagadoPorCuota: Map<string, number> } | { ok: false }> {
  const pagadoPorCuota = new Map<string, number>();
  if (cuotaIds.length === 0) return { ok: true, pagadoPorCuota };

  const { data, error } = await supabase
    .from("pago_aplicaciones")
    .select("cuota_id, importe")
    .in("cuota_id", [...cuotaIds])
    .is("revertida_en", null);

  if (error) {
    console.error("No se pudieron obtener las aplicaciones activas de cuotas.", {
      codigo: codigoErrorSeguro(error),
    });
    return { ok: false };
  }

  const parsed = z.array(aplicacionCuotaFilaSchema).safeParse(data ?? []);
  if (!parsed.success) {
    console.error("Las aplicaciones de cuotas devolvieron un formato inesperado.");
    return { ok: false };
  }

  for (const fila of parsed.data) {
    const centavos = parsearImporteDecimal(fila.importe);
    if (centavos === null) {
      console.error("Una aplicación de cuota devolvió un importe inválido.");
      return { ok: false };
    }
    pagadoPorCuota.set(fila.cuota_id, (pagadoPorCuota.get(fila.cuota_id) ?? 0) + centavos);
  }

  return { ok: true, pagadoPorCuota };
}

function construirCuotaCalculada(
  cuota: Cuota,
  pagadoCentavos: number,
  fechaReferencia: string,
): Omit<CuotaAdminResumen, "socio"> {
  const importeCentavos = parsearImporteDecimal(cuota.importe);
  if (importeCentavos === null) {
    throw new Error("Importe de cuota inválido.");
  }

  const saldoCentavos = Math.max(importeCentavos - pagadoCentavos, 0);
  const estado = calcularEstadoCuota({
    importeCentavos,
    pagadoCentavos,
    fechaGraciaHasta: cuota.fecha_gracia_hasta,
    fechaReferencia,
  });

  return {
    id: cuota.id,
    socioId: cuota.socio_id,
    periodo: cuota.periodo,
    importe: cuota.importe,
    pagado: formatearCentavosAImporteDecimal(pagadoCentavos),
    saldo: formatearCentavosAImporteDecimal(saldoCentavos),
    fechaVencimiento: cuota.fecha_vencimiento,
    fechaGraciaHasta: cuota.fecha_gracia_hasta,
    estado,
    creadaEn: cuota.creada_en,
    actualizadaEn: cuota.actualizada_en,
  };
}

export async function listarCuotasAdmin(
  supabase: SupabaseClient,
  filtros: FiltrosCuotas,
  fechaReferencia: string = fechaActualClubISO(),
): Promise<ResultadoListadoCuotas> {
  let idsSociosFiltrados: string[] | null = null;

  if (filtros.busqueda) {
    const busqueda = await buscarIdsSociosPorTexto(supabase, filtros.busqueda);
    if (!busqueda.ok) return { ok: false };
    idsSociosFiltrados = busqueda.ids;
    if (idsSociosFiltrados.length === 0) {
      return { ok: true, cuotas: [], total: 0, totalPaginas: 0 };
    }
  }

  let consulta = supabase.from("cuotas").select(COLUMNAS_CUOTA_ADMIN, { count: "exact" });

  if (filtros.periodo) consulta = consulta.eq("periodo", filtros.periodo);
  if (filtros.estado) consulta = consulta.eq("estado", filtros.estado);
  if (filtros.socioId) consulta = consulta.eq("socio_id", filtros.socioId);
  if (idsSociosFiltrados) consulta = consulta.in("socio_id", idsSociosFiltrados);

  const { desde, hasta } = rangoPagina(filtros.pagina, CUOTAS_POR_PAGINA);
  const { data, error, count } = await consulta
    .order("periodo", { ascending: false })
    .order("creada_en", { ascending: false })
    .order("id", { ascending: false })
    .range(desde, hasta);

  if (error) {
    console.error("No se pudo obtener el listado de cuotas.", {
      codigo: codigoErrorSeguro(error),
    });
    return { ok: false };
  }

  const parseadas = z.array(cuotaSchema).safeParse(data ?? []);
  if (!parseadas.success) {
    console.error("El listado de cuotas devolvío filas con un formato inesperado.");
    return { ok: false };
  }

  const total = typeof count === "number" && count >= 0 ? count : parseadas.data.length;
  const totalPaginas = calcularTotalPaginas(total, CUOTAS_POR_PAGINA);

  if (parseadas.data.length === 0) {
    return { ok: true, cuotas: [], total, totalPaginas };
  }

  const socios = await obtenerSociosResumenPorIds(
    supabase,
    parseadas.data.map((cuota) => cuota.socio_id),
  );
  if (!socios.ok) return { ok: false };

  const pagos = await obtenerAplicacionesActivasPorCuota(
    supabase,
    parseadas.data.map((cuota) => cuota.id),
  );
  if (!pagos.ok) return { ok: false };

  const cuotas: CuotaAdminResumen[] = [];
  for (const cuota of parseadas.data) {
    const socio = socios.socios.get(cuota.socio_id);
    if (!socio) {
      console.error("Una cuota hace referencia a un socio inexistente.");
      return { ok: false };
    }

    try {
      cuotas.push({
        ...construirCuotaCalculada(cuota, pagos.pagadoPorCuota.get(cuota.id) ?? 0, fechaReferencia),
        socio,
      });
    } catch {
      console.error("Una cuota devolvió un importe inválido.");
      return { ok: false };
    }
  }

  return { ok: true, cuotas, total, totalPaginas };
}

export async function obtenerCuotaAdmin(
  supabase: SupabaseClient,
  id: string,
  fechaReferencia: string = fechaActualClubISO(),
): Promise<ResultadoDetalleCuota> {
  const { data, error } = await supabase
    .from("cuotas")
    .select(COLUMNAS_CUOTA_ADMIN)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    console.error("No se pudo obtener la cuota.", { codigo: codigoErrorSeguro(error) });
    return { ok: false, motivo: "error" };
  }

  if (!data) return { ok: false, motivo: "no_encontrado" };

  const cuota = cuotaSchema.safeParse(data);
  if (!cuota.success) {
    console.error("La cuota devolvió un formato inesperado.");
    return { ok: false, motivo: "error" };
  }

  const socio = await obtenerSocioResumenAdmin(supabase, cuota.data.socio_id);
  if (!socio.ok) {
    return { ok: false, motivo: socio.motivo === "no_encontrado" ? "error" : "error" };
  }

  const [aplicacionesRespuesta, eventosRespuesta] = await Promise.all([
    supabase
      .from("pago_aplicaciones")
      .select(COLUMNAS_APLICACIONES_PAGO)
      .eq("cuota_id", id)
      .order("creado_en", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("cuotas_pagos_eventos")
      .select(COLUMNAS_EVENTOS_CUOTAS_PAGOS)
      .eq("cuota_id", id)
      .order("creado_en", { ascending: false })
      .order("id", { ascending: false }),
  ]);

  if (aplicacionesRespuesta.error) {
    console.error("No se pudieron obtener las aplicaciones de la cuota.", {
      codigo: codigoErrorSeguro(aplicacionesRespuesta.error),
    });
    return { ok: false, motivo: "error" };
  }

  const aplicaciones = z.array(aplicacionPagoSchema).safeParse(aplicacionesRespuesta.data ?? []);
  if (!aplicaciones.success) {
    console.error("Las aplicaciones de la cuota devolvieron un formato inesperado.");
    return { ok: false, motivo: "error" };
  }

  if (eventosRespuesta.error) {
    console.error("No se pudo obtener el historial de la cuota.", {
      codigo: codigoErrorSeguro(eventosRespuesta.error),
    });
    return { ok: false, motivo: "error" };
  }

  const eventos = z.array(eventoCuotasPagosSchema).safeParse(eventosRespuesta.data ?? []);
  if (!eventos.success) {
    console.error("El historial de la cuota devolvió un formato inesperado.");
    return { ok: false, motivo: "error" };
  }

  const pagoIds = [...new Set(aplicaciones.data.map((aplicacion) => aplicacion.pago_id))];
  const pagosPorId = new Map<string, PagoReferenciaCuota>();
  if (pagoIds.length > 0) {
    const pagosRespuesta = await supabase
      .from("pagos")
      .select("id, importe, fecha_pago, anulado_en")
      .in("id", pagoIds);

    if (pagosRespuesta.error) {
      console.error("No se pudieron obtener los pagos de la cuota.", {
        codigo: codigoErrorSeguro(pagosRespuesta.error),
      });
      return { ok: false, motivo: "error" };
    }

    const pagos = z.array(pagoReferenciaSchema).safeParse(pagosRespuesta.data ?? []);
    if (!pagos.success) {
      console.error("Los pagos de la cuota devolvieron un formato inesperado.");
      return { ok: false, motivo: "error" };
    }

    for (const pago of pagos.data) {
      pagosPorId.set(pago.id, {
        id: pago.id,
        importe: pago.importe,
        fechaPago: pago.fecha_pago,
        estado: pago.anulado_en ? "anulado" : "activo",
      });
    }
  }

  let pagadoCentavos = 0;
  for (const aplicacion of aplicaciones.data) {
    if (aplicacion.revertida_en !== null) continue;
    const centavos = parsearImporteDecimal(aplicacion.importe);
    if (centavos === null) {
      console.error("Una aplicación de la cuota devolvió un importe inválido.");
      return { ok: false, motivo: "error" };
    }
    pagadoCentavos += centavos;
  }

  let cuotaCalculada: Omit<CuotaAdminResumen, "socio">;
  try {
    cuotaCalculada = construirCuotaCalculada(cuota.data, pagadoCentavos, fechaReferencia);
  } catch {
    console.error("La cuota devolvió un importe inválido.");
    return { ok: false, motivo: "error" };
  }

  return {
    ok: true,
    detalle: {
      cuota: cuotaCalculada,
      socio: socio.socio,
      aplicaciones: aplicaciones.data.map((aplicacion) => ({
        ...aplicacion,
        estado: aplicacion.revertida_en ? "revertida" : "activa",
        pago: pagosPorId.get(aplicacion.pago_id) ?? null,
      })),
      eventos: eventos.data,
    },
  };
}

export async function obtenerConfiguracionCuotaAdmin(
  supabase: SupabaseClient,
): Promise<ResultadoConfiguracionCuotaAdmin> {
  const { data, error } = await supabase
    .from("cuotas_configuracion")
    .select(COLUMNAS_CONFIGURACION_CUOTA)
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    console.error("No se pudo obtener la configuración de cuotas.", {
      codigo: codigoErrorSeguro(error),
    });
    return { ok: false };
  }

  if (!data) return { ok: true, configuracion: null };

  const parsed = configuracionCuotaAdminSchema.safeParse(data);
  if (!parsed.success) {
    console.error("La configuración de cuotas devolvió un formato inesperado.");
    console.error("ERROR ZOD - issues:", parsed.error.issues.map(i => ({path: i.path, expected: i.expected, received: typeof i.received, message: i.message})));
    console.error("ERROR ZOD - data type:", typeof data, "data keys:", data ? Object.keys(data) : "null");
    return { ok: false };
  }

  const importeMensual = typeof parsed.data.importe_mensual === "number"
      ? String(parsed.data.importe_mensual)
      : parsed.data.importe_mensual;

  const actualizadoPor = typeof parsed.data.actualizado_por === "number"
      ? String(parsed.data.actualizado_por)
      : parsed.data.actualizado_por;

  return {
    ok: true,
    configuracion: {
      importe_mensual: importeMensual,
      actualizado_en: parsed.data.actualizado_en,
      actualizado_por: actualizadoPor,
    },
  };
}