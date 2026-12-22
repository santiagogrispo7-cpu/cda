import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { aprobarSolicitudAction, rechazarSolicitudAction } from "./solicitudes-actions";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);
const SOCIO_ID = "8f6d1c2a-3b4e-4f5a-9b6c-7d8e9f0a1b2c";

function mockAdmin(options: { role?: string; rpcError?: unknown } = {}) {
  const rpc = vi.fn().mockResolvedValue({ error: options.rpcError ?? null });
  const getUser = vi.fn().mockResolvedValue({
    data: { user: { id: "admin-id", app_metadata: { role: options.role ?? "admin" } } },
    error: null,
  });

  createClientMock.mockResolvedValue({ rpc, auth: { getUser } } as never);
  return { rpc, getUser };
}

describe("acciones de solicitudes de socios", () => {
  beforeEach(() => {
    createClientMock.mockReset();
  });

  it("rechaza la aprobación si el usuario no es administrador", async () => {
    const { rpc } = mockAdmin({ role: "socio" });
    const formData = new FormData();
    formData.set("socioId", SOCIO_ID);

    const result = await aprobarSolicitudAction(null, formData);

    expect(result).toEqual({ ok: false, message: "No autorizado." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("aprueba mediante la RPC cuando el usuario es administrador", async () => {
    const { rpc } = mockAdmin();
    const formData = new FormData();
    formData.set("socioId", SOCIO_ID);

    const result = await aprobarSolicitudAction(null, formData);

    expect(result).toEqual({ ok: true, message: "Solicitud aprobada." });
    expect(rpc).toHaveBeenCalledWith("aprobar_solicitud", { p_socio_id: SOCIO_ID });
  });

  it("valida el identificador antes de llamar a Supabase", async () => {
    const formData = new FormData();
    formData.set("socioId", "no-es-un-uuid");

    const result = await aprobarSolicitudAction(null, formData);

    expect(result).toEqual({ ok: false, message: "Solicitud inválida." });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rechaza indicando el motivo normalizado", async () => {
    const { rpc } = mockAdmin();
    const formData = new FormData();
    formData.set("socioId", SOCIO_ID);
    formData.set("motivo", "  datos incompletos  ");

    const result = await rechazarSolicitudAction(null, formData);

    expect(result).toEqual({ ok: true, message: "Solicitud rechazada." });
    expect(rpc).toHaveBeenCalledWith("rechazar_solicitud", {
      p_socio_id: SOCIO_ID,
      p_motivo: "datos incompletos",
    });
  });

  it("limita el largo del motivo de rechazo", async () => {
    const formData = new FormData();
    formData.set("socioId", SOCIO_ID);
    formData.set("motivo", "x".repeat(301));

    const result = await rechazarSolicitudAction(null, formData);

    expect(result?.ok).toBe(false);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("muestra un error claro si el correo del socio no está confirmado", async () => {
    mockAdmin({
      rpcError: {
        message: "El correo electrónico del socio todavía no está confirmado",
      },
    });
    const formData = new FormData();
    formData.set("socioId", SOCIO_ID);

    const result = await aprobarSolicitudAction(null, formData);

    expect(result).toEqual({
      ok: false,
      message:
        "No se puede aprobar la solicitud: el correo electrónico del socio todavía no está confirmado.",
    });
  });

  it("muestra un error claro si un administrador intenta aprobar su propia solicitud", async () => {
    mockAdmin({
      rpcError: { message: "No podés aprobar tu propia solicitud" },
    });
    const formData = new FormData();
    formData.set("socioId", SOCIO_ID);

    const result = await aprobarSolicitudAction(null, formData);

    expect(result).toEqual({
      ok: false,
      message: "No podés aprobar tu propia solicitud.",
    });
  });

  it("muestra un error claro si un administrador intenta rechazar su propia solicitud", async () => {
    mockAdmin({
      rpcError: { message: "No podés rechazar tu propia solicitud" },
    });
    const formData = new FormData();
    formData.set("socioId", SOCIO_ID);

    const result = await rechazarSolicitudAction(null, formData);

    expect(result).toEqual({
      ok: false,
      message: "No podés rechazar tu propia solicitud.",
    });
  });

  it("muestra un error claro si la reserva de DNI de la solicitud está vencida", async () => {
    mockAdmin({
      rpcError: { message: "La solicitud está vencida" },
    });
    const formData = new FormData();
    formData.set("socioId", SOCIO_ID);

    const result = await aprobarSolicitudAction(null, formData);

    expect(result).toEqual({
      ok: false,
      message: "No se puede aprobar la solicitud: la reserva de DNI está vencida.",
    });
  });
});
