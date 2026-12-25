import type { SupabaseClient } from "@supabase/supabase-js";
import { vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { crearClienteFalso, type RespuestaSupabase } from "./supabase-fake";

export type OpcionesPaginaAdmin = {
  role?: string | null;
  claims?: unknown;
  claimsData?: { data: { claims: unknown } | null; error: unknown } | null;
  claimsError?: unknown;
  bloqueoData?: unknown;
  bloqueoError?: unknown;
  bloqueoRejects?: boolean;
  rpc?: (
    nombre: string,
    parametros?: Record<string, unknown>,
  ) => Promise<RespuestaSupabase> | RespuestaSupabase;
  tablas?: Record<string, RespuestaSupabase[]>;
};

/**
 * Simula el cliente Supabase de una página administrativa: sesión con claims,
 * RPC de bloqueo administrativo y consultas por tabla en cola.
 */
export function mockPaginaAdmin(options: OpcionesPaginaAdmin = {}) {
  const role = options.role === undefined ? "admin_general" : options.role;
  const defaultClaims = {
    sub: "user-1",
    amr: [{ method: "password" }],
    app_metadata: role === null ? {} : { role },
  };
  const getClaims = vi.fn().mockResolvedValue(
    options.claimsError
      ? { data: null, error: options.claimsError }
      : options.claimsData !== undefined
        ? options.claimsData
        : {
            data: {
              claims: options.claims !== undefined ? options.claims : defaultClaims,
            },
            error: null,
          },
  );

  const cliente = crearClienteFalso({
    tablas: options.tablas,
    rpc: async (nombre, parametros) => {
      if (nombre === "acceso_administrativo_bloqueado") {
        if (options.bloqueoRejects) throw new Error("fallo con token secreto");
        if (options.bloqueoError !== undefined) {
          return { data: null, error: options.bloqueoError };
        }
        return {
          data: options.bloqueoData === undefined ? false : options.bloqueoData,
          error: null,
        };
      }

      if (options.rpc) return options.rpc(nombre, parametros);
      return { data: null, error: null };
    },
  });

  const supabase = {
    ...cliente.supabase,
    auth: { getClaims },
  } as unknown as SupabaseClient;

  vi.mocked(createClient).mockResolvedValue(supabase as never);

  return { ...cliente, supabase, getClaims };
}
