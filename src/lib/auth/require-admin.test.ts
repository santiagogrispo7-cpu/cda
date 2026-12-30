import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { requerirGestionContenido, requerirGestionSocios } from "./require-admin";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);
const USER_ID = "10000000-0000-4000-8000-000000000003";

type Opciones = {
  role?: string | null;
  amr?: unknown;
  claimsError?: unknown;
  bloqueoData?: unknown;
  bloqueoError?: unknown;
  bloqueoRejects?: boolean;
};

function simularCliente(opciones: Opciones = {}) {
  const role = opciones.role === undefined ? "admin_contenido" : opciones.role;
  const getClaims = vi.fn().mockResolvedValue(
    opciones.claimsError
      ? { data: null, error: opciones.claimsError }
      : {
          data: {
            claims: {
              sub: USER_ID,
              amr: opciones.amr === undefined ? [{ method: "password" }] : opciones.amr,
              app_metadata: role === null ? {} : { role },
            },
          },
          error: null,
        },
  );
  const rpc = vi.fn().mockImplementation(async (nombre: string) => {
    if (nombre === "acceso_administrativo_bloqueado") {
      if (opciones.bloqueoRejects) throw new Error("fallo con token secreto");
      if (opciones.bloqueoError !== undefined) {
        return { data: null, error: opciones.bloqueoError };
      }
      return {
        data: opciones.bloqueoData === undefined ? false : opciones.bloqueoData,
        error: null,
      };
    }
    return { data: null, error: null };
  });

  const supabase = { auth: { getClaims }, rpc };
  createClientMock.mockResolvedValue(supabase as never);
  return { supabase, getClaims, rpc };
}

describe("requerirGestionContenido", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it.each(["admin_general", "admin_contenido"] as const)(
    "permite el acceso a %s con sesión normal y sin bloqueo",
    async (role) => {
      const { supabase } = simularCliente({ role });

      const resultado = await requerirGestionContenido();

      expect(resultado).toEqual({ ok: true, supabase, userId: USER_ID });
    },
  );

  it.each(["admin_socios", "socio", null] as const)(
    "deniega el acceso al rol %s sin consultar el bloqueo",
    async (role) => {
      const { rpc } = simularCliente({ role });

      const resultado = await requerirGestionContenido();

      expect(resultado).toEqual({ ok: false, error: "No autorizado." });
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it("deniega una sesión de recuperación aunque el rol sea admin_general", async () => {
    const { rpc } = simularCliente({
      role: "admin_general",
      amr: [{ method: "recovery" }],
    });

    const resultado = await requerirGestionContenido();

    expect(resultado).toEqual({ ok: false, error: "No autorizado." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("deniega una sesión inválida o ausente", async () => {
    simularCliente({ amr: [] });
    expect(await requerirGestionContenido()).toEqual({ ok: false, error: "No autorizado." });

    simularCliente({
      claimsError: { name: "AuthSessionMissingError", message: "Auth session missing!" },
    });
    expect(await requerirGestionContenido()).toEqual({ ok: false, error: "No autorizado." });
  });

  it("deniega un administrador bloqueado o con error de verificación", async () => {
    simularCliente({ role: "admin_general", bloqueoData: true });
    expect(await requerirGestionContenido()).toEqual({ ok: false, error: "No autorizado." });

    simularCliente({
      role: "admin_general",
      bloqueoError: { code: "database_unavailable", message: "token secreto" },
    });
    expect(await requerirGestionContenido()).toEqual({ ok: false, error: "No autorizado." });

    simularCliente({ role: "admin_general", bloqueoRejects: true });
    expect(await requerirGestionContenido()).toEqual({ ok: false, error: "No autorizado." });

    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });
});

describe("requerirGestionSocios", () => {
  beforeEach(() => {
    createClientMock.mockReset();
  });

  it.each(["admin_general", "admin_socios"] as const)("permite el acceso a %s", async (role) => {
    const { supabase } = simularCliente({ role });

    const resultado = await requerirGestionSocios();

    expect(resultado).toEqual({ ok: true, supabase, userId: USER_ID });
  });

  it.each(["admin_contenido", "socio"] as const)("deniega el acceso a %s", async (role) => {
    simularCliente({ role });

    expect(await requerirGestionSocios()).toEqual({ ok: false, error: "No autorizado." });
  });
});
