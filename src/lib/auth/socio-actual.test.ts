import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { getCuentaActual } from "./socio-actual";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);

const NORMAL_CLAIMS = {
  sub: "user-1",
  email: "ana@club.org",
  amr: [{ method: "password" }],
  app_metadata: {},
};

const SOCIO_APROBADO = {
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
  membresia_estado: "activa",
};

type MockOptions = {
  row?: unknown;
  rowError?: unknown;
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
    data: options.row === undefined ? SOCIO_APROBADO : options.row,
    error: options.rowError ?? null,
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

describe("getCuentaActual", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("materializa reservas vencidas y devuelve la cuenta con socio y estado de membresía", async () => {
    const { rpc, from, select, eq } = mockSupabase();

    const cuenta = await getCuentaActual();

    expect(cuenta).toEqual({
      estado: "con_socio",
      email: "ana@club.org",
      socio: SOCIO_APROBADO,
    });
    expect(rpc).toHaveBeenCalledWith("materializar_reservas_vencidas");
    expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(from.mock.invocationCallOrder[0] ?? 0);
    expect(select).toHaveBeenCalledWith(
      "id, user_id, nombre, apellido, email, rol, estado, motivo_rechazo, confirmado_en, expira_en, membresia_estado",
    );
    expect(eq).toHaveBeenCalledWith("user_id", "user-1");
  });

  it("acepta una solicitud expirada con membresía nula", async () => {
    mockSupabase({
      row: {
        ...SOCIO_APROBADO,
        estado: "expirada",
        membresia_estado: null,
        expira_en: "2026-12-22T10:00:00.000Z",
      },
    });

    const cuenta = await getCuentaActual();

    expect(cuenta.estado).toBe("con_socio");
    if (cuenta.estado === "con_socio") {
      expect(cuenta.socio.estado).toBe("expirada");
      expect(cuenta.socio.membresia_estado).toBeNull();
    }
  });

  it("devuelve cuenta personal con el correo de la sesión cuando no hay fila de socio", async () => {
    const { rpc, from } = mockSupabase({ row: null });

    const cuenta = await getCuentaActual();

    expect(cuenta).toEqual({ estado: "personal", email: "ana@club.org" });
    expect(rpc).toHaveBeenCalledWith("materializar_reservas_vencidas");
    expect(from).toHaveBeenCalledWith("socios");
  });

  it("devuelve cuenta personal con correo nulo si los claims no traen email", async () => {
    mockSupabase({
      row: null,
      claims: { sub: "user-1", amr: [{ method: "password" }], app_metadata: {} },
    });

    const cuenta = await getCuentaActual();

    expect(cuenta).toEqual({ estado: "personal", email: null });
  });

  it("usa el correo de los claims si la fila de socio viene sin correo", async () => {
    mockSupabase({ row: { ...SOCIO_APROBADO, email: "" } });

    const cuenta = await getCuentaActual();

    expect(cuenta.estado).toBe("con_socio");
    if (cuenta.estado === "con_socio") {
      expect(cuenta.email).toBe("ana@club.org");
    }
  });

  it("devuelve error si la fila no tiene un formato válido", async () => {
    mockSupabase({
      row: { ...SOCIO_APROBADO, estado: "desconocido" },
    });

    await expect(getCuentaActual()).resolves.toEqual({ estado: "error" });
  });

  it("devuelve error si falla la materialización sin consultar socios", async () => {
    const { rpc, from } = mockSupabase({
      rpcError: { code: "XX000", message: "fallo de base con detalle interno" },
    });

    await expect(getCuentaActual()).resolves.toEqual({ estado: "error" });
    expect(rpc).toHaveBeenCalledWith("materializar_reservas_vencidas");
    expect(from).not.toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalledWith("Error al materializar reservas vencidas.", {
      code: "XX000",
    });
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("detalle interno");
  });

  it("devuelve error si falla la consulta de socios y no lo confunde con cuenta personal", async () => {
    mockSupabase({
      row: null,
      rowError: { code: "PGRST116", message: "detalle interno" },
    });

    await expect(getCuentaActual()).resolves.toEqual({ estado: "error" });
    expect(consoleErrorSpy).toHaveBeenCalledWith("Error al consultar la cuenta del socio.", {
      code: "PGRST116",
    });
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("detalle interno");
  });

  it("devuelve sin_sesion cuando no hay sesión", async () => {
    const { rpc, from } = mockSupabase({
      claimsData: { data: null, error: null },
    });

    await expect(getCuentaActual()).resolves.toEqual({ estado: "sin_sesion" });
    expect(rpc).not.toHaveBeenCalled();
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
    [
      "un error al verificar la sesión",
      { claimsError: { status: 401, code: "bad_jwt", message: "token secreto" } },
    ],
  ])("devuelve sesion_invalida sin materializar ni consultar socios con %s", async (_caso, options) => {
    const { rpc, from } = mockSupabase(options);

    await expect(getCuentaActual()).resolves.toEqual({ estado: "sesion_invalida" });
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
    if (options.claimsError) {
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
    }
  });
});
