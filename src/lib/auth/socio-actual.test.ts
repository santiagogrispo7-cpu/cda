import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { getSocioActual } from "./socio-actual";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);

const NORMAL_CLAIMS = {
  sub: "user-1",
  amr: [{ method: "password" }],
  app_metadata: {},
};

type MockOptions = {
  row?: unknown;
  rpcError?: unknown;
  claims?: unknown;
  claimsData?: { data: { claims: unknown } | null; error: unknown } | null;
  claimsError?: unknown;
};

function mockSupabase(options: MockOptions = {}) {
  const getClaims = vi.fn().mockResolvedValue(
    options.claimsError
      ? { data: null, error: options.claimsError }
      : options.claimsData !== undefined
        ? options.claimsData
        : {
            data: {
              claims: options.claims !== undefined ? options.claims : NORMAL_CLAIMS,
            },
            error: null,
          },
  );
  const rpc = vi.fn().mockResolvedValue({ data: null, error: options.rpcError ?? null });

  const maybeSingle = vi.fn().mockResolvedValue({
    data:
      options.row === undefined
        ? {
            id: "socio-1",
            user_id: "user-1",
            nombre: "Ana",
            apellido: "Pérez",
            email: "ana@club.org",
            rol: "socio",
            estado: "aprobada",
            motivo_rechazo: null,
            confirmado_en: "2026-12-20T10:00:00.000Z",
            expira_en: null,
          }
        : options.row,
    error: null,
  });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });

  createClientMock.mockResolvedValue({
    auth: { getClaims },
    rpc,
    from,
  } as never);

  return { getClaims, rpc, from, select, eq };
}

describe("getSocioActual", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("materializa reservas vencidas y acepta el estado expirada seleccionando las columnas de vigencia", async () => {
    const { rpc, from, select, eq } = mockSupabase({
      row: {
        id: "socio-1",
        user_id: "user-1",
        nombre: "Ana",
        apellido: "Pérez",
        email: "ana@club.org",
        rol: "socio",
        estado: "expirada",
        motivo_rechazo: null,
        confirmado_en: "2026-12-20T10:00:00.000Z",
        expira_en: "2026-12-22T10:00:00.000Z",
      },
    });

    const socio = await getSocioActual();

    expect(socio?.estado).toBe("expirada");
    expect(socio?.confirmado_en).toBe("2026-12-20T10:00:00.000Z");
    expect(socio?.expira_en).toBe("2026-12-22T10:00:00.000Z");
    expect(rpc).toHaveBeenCalledWith("materializar_reservas_vencidas");
    expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(from.mock.invocationCallOrder[0] ?? 0);
    expect(select).toHaveBeenCalledWith(
      "id, user_id, nombre, apellido, email, rol, estado, motivo_rechazo, confirmado_en, expira_en",
    );
    expect(eq).toHaveBeenCalledWith("user_id", "user-1");
  });

  it("devuelve null si la fila no tiene un estado conocido", async () => {
    mockSupabase({
      row: {
        id: "socio-1",
        user_id: "user-1",
        nombre: "Ana",
        apellido: "Pérez",
        email: "ana@club.org",
        rol: "socio",
        estado: "desconocido",
        motivo_rechazo: null,
        confirmado_en: null,
        expira_en: null,
      },
    });

    await expect(getSocioActual()).resolves.toBeNull();
  });

  it("devuelve null si falla la materialización sin consultar socios", async () => {
    const { rpc, from } = mockSupabase({
      rpcError: { message: "fallo de base" },
    });

    await expect(getSocioActual()).resolves.toBeNull();
    expect(rpc).toHaveBeenCalledWith("materializar_reservas_vencidas");
    expect(from).not.toHaveBeenCalled();
  });

  it.each<[string, MockOptions]>([
    [
      "una sesión de recuperación",
      { claims: { sub: "user-1", amr: [{ method: "recovery" }], app_metadata: {} } },
    ],
    [
      "una AMR inválida",
      { claims: { sub: "user-1", amr: [], app_metadata: {} } },
    ],
    [
      "una AMR malformada",
      { claims: { sub: "user-1", amr: [null], app_metadata: {} } },
    ],
    ["una sesión ausente", { claimsData: { data: null, error: null } }],
    [
      "un error al verificar la sesión",
      { claimsError: { status: 401, code: "bad_jwt", message: "token" } },
    ],
  ])("devuelve null sin materializar ni consultar socios con %s", async (_caso, options) => {
    const { rpc, from } = mockSupabase(options);

    await expect(getSocioActual()).resolves.toBeNull();
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
    if (options.claimsError) {
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token");
    }
  });
});
