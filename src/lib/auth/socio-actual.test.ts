import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { getSocioActual } from "./socio-actual";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);

function mockSocioRow(row: unknown) {
  const maybeSingle = vi.fn().mockResolvedValue({ data: row, error: null });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  const getUser = vi.fn().mockResolvedValue({
    data: { user: { id: "user-1" } },
    error: null,
  });

  createClientMock.mockResolvedValue({ auth: { getUser }, from } as never);
  return { select, eq };
}

describe("getSocioActual", () => {
  beforeEach(() => {
    createClientMock.mockReset();
  });

  it("acepta el estado expirada y selecciona las columnas de vigencia", async () => {
    const { select, eq } = mockSocioRow({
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
    });

    const socio = await getSocioActual();

    expect(socio?.estado).toBe("expirada");
    expect(socio?.confirmado_en).toBe("2026-12-20T10:00:00.000Z");
    expect(socio?.expira_en).toBe("2026-12-22T10:00:00.000Z");
    expect(select).toHaveBeenCalledWith(
      "id, user_id, nombre, apellido, email, rol, estado, motivo_rechazo, confirmado_en, expira_en",
    );
    expect(eq).toHaveBeenCalledWith("user_id", "user-1");
  });

  it("devuelve null si la fila no tiene un estado conocido", async () => {
    mockSocioRow({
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
    });

    await expect(getSocioActual()).resolves.toBeNull();
  });
});
