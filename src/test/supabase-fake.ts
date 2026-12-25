import type { SupabaseClient } from "@supabase/supabase-js";
import { vi } from "vitest";

export type RespuestaSupabase = {
  data: unknown;
  error: unknown;
  count?: number | null;
};

export type ConstructorFalso = {
  select: ReturnType<typeof vi.fn>;
  eq: ReturnType<typeof vi.fn>;
  in: ReturnType<typeof vi.fn>;
  is: ReturnType<typeof vi.fn>;
  or: ReturnType<typeof vi.fn>;
  order: ReturnType<typeof vi.fn>;
  range: ReturnType<typeof vi.fn>;
  limit: ReturnType<typeof vi.fn>;
  not: ReturnType<typeof vi.fn>;
  maybeSingle: ReturnType<typeof vi.fn>;
  then: (
    onFulfilled?: (value: RespuestaSupabase) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) => Promise<unknown>;
};

export function crearConstructorFalso(respuesta: RespuestaSupabase): ConstructorFalso {
  const builder: Record<string, unknown> = {};
  const metodos = [
    "select",
    "eq",
    "in",
    "is",
    "or",
    "order",
    "range",
    "limit",
    "not",
  ] as const;

  for (const metodo of metodos) {
    builder[metodo] = vi.fn(() => builder);
  }

  builder.maybeSingle = vi.fn(async () => respuesta);
  builder.then = (
    onFulfilled?: (value: RespuestaSupabase) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) => Promise.resolve(respuesta).then(onFulfilled, onRejected);

  return builder as unknown as ConstructorFalso;
}

export type ClienteFalso = {
  supabase: SupabaseClient;
  from: ReturnType<typeof vi.fn>;
  rpc: ReturnType<typeof vi.fn>;
  consultas: Record<string, ConstructorFalso[]>;
};

export function crearClienteFalso(config: {
  tablas?: Record<string, RespuestaSupabase[]>;
  rpc?: (
    nombre: string,
    parametros?: Record<string, unknown>,
  ) => Promise<RespuestaSupabase> | RespuestaSupabase;
}): ClienteFalso {
  const colas: Record<string, RespuestaSupabase[]> = {};
  for (const [tabla, respuestas] of Object.entries(config.tablas ?? {})) {
    colas[tabla] = [...respuestas];
  }

  const consultas: Record<string, ConstructorFalso[]> = {};
  const from = vi.fn((tabla: string) => {
    const cola = colas[tabla];
    if (!cola || cola.length === 0) {
      throw new Error(`Consulta inesperada a la tabla ${tabla}`);
    }
    const respuesta = cola.shift() as RespuestaSupabase;
    const constructor = crearConstructorFalso(respuesta);
    if (!consultas[tabla]) consultas[tabla] = [];
    consultas[tabla].push(constructor);
    return constructor;
  });

  const rpc = vi.fn(
    async (nombre: string, parametros?: Record<string, unknown>) => {
      if (!config.rpc) return { data: null, error: null };
      return config.rpc(nombre, parametros);
    },
  );

  return {
    supabase: { from, rpc } as unknown as SupabaseClient,
    from,
    rpc,
    consultas,
  };
}
