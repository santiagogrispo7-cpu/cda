import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { crearBackendSupabaseRecuperacionAdmin } from "./supabase-backend";

const PROCESO_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const HASH = "a".repeat(64);
const EXPIRA = "2026-12-24T12:20:00.000Z";
const MOTIVO = "Fallo controlado";

function crearCliente() {
  const rpc = vi.fn();
  const updateUserById = vi.fn();
  const cliente = {
    rpc,
    auth: { admin: { updateUserById } },
  } as unknown as SupabaseClient;

  return { cliente, rpc, updateUserById };
}

describe("crearBackendSupabaseRecuperacionAdmin", () => {
  it("solicita la recuperación por RPC con email y hash del token", async () => {
    const { cliente, rpc } = crearCliente();
    rpc.mockResolvedValue({
      data: { resultado: "creado", proceso_id: PROCESO_ID, expira_en: EXPIRA },
      error: null,
    });
    const backend = crearBackendSupabaseRecuperacionAdmin(cliente);

    const resultado = await backend.solicitar({
      email: "admin@club.org",
      tokenHash: HASH,
    });

    expect(resultado).toEqual({
      ok: true,
      data: { resultado: "creado", proceso_id: PROCESO_ID, expira_en: EXPIRA },
    });
    expect(rpc).toHaveBeenCalledWith("admin_recuperacion_solicitar", {
      p_email: "admin@club.org",
      p_token_hash: HASH,
    });
  });

  it("acepta la respuesta no_encontrado de la solicitud", async () => {
    const { cliente, rpc } = crearCliente();
    rpc.mockResolvedValue({ data: { resultado: "no_encontrado" }, error: null });
    const backend = crearBackendSupabaseRecuperacionAdmin(cliente);

    await expect(
      backend.solicitar({ email: "nadie@club.org", tokenHash: HASH }),
    ).resolves.toEqual({ ok: true, data: { resultado: "no_encontrado" } });
  });

  it.each([
    [{ resultado: "valido", expira_en: EXPIRA }],
    [{ resultado: "usado" }],
    [{ resultado: "expirado" }],
    [{ resultado: "invalido" }],
  ])("consulta el token por RPC y valida la respuesta %j", async (data) => {
    const { cliente, rpc } = crearCliente();
    rpc.mockResolvedValue({ data, error: null });
    const backend = crearBackendSupabaseRecuperacionAdmin(cliente);

    await expect(backend.consultar(HASH)).resolves.toEqual({ ok: true, data });
    expect(rpc).toHaveBeenCalledWith("admin_recuperacion_consultar", {
      p_token_hash: HASH,
    });
  });

  it.each([
    [
      {
        resultado: "consumido",
        proceso_id: PROCESO_ID,
        user_id: USER_ID,
        expira_en: EXPIRA,
      },
    ],
    [{ resultado: "usado" }],
    [{ resultado: "expirado" }],
    [{ resultado: "invalido" }],
    [{ resultado: "no_autorizado" }],
  ])("consume el token por RPC y valida la respuesta %j", async (data) => {
    const { cliente, rpc } = crearCliente();
    rpc.mockResolvedValue({ data, error: null });
    const backend = crearBackendSupabaseRecuperacionAdmin(cliente);

    await expect(backend.consumir(HASH)).resolves.toEqual({ ok: true, data });
    expect(rpc).toHaveBeenCalledWith("admin_recuperacion_consumir", {
      p_token_hash: HASH,
    });
  });

  it.each([
    [{ resultado: "fallida", fallida_en: EXPIRA }],
    [{ resultado: "no_encontrado" }],
    [{ resultado: "estado_invalido" }],
  ])("marca el proceso como fallido y valida la respuesta %j", async (data) => {
    const { cliente, rpc } = crearCliente();
    rpc.mockResolvedValue({ data, error: null });
    const backend = crearBackendSupabaseRecuperacionAdmin(cliente);

    await expect(backend.fallar(PROCESO_ID, MOTIVO)).resolves.toEqual({ ok: true, data });
    expect(rpc).toHaveBeenCalledWith("admin_recuperacion_fallar", {
      p_proceso_id: PROCESO_ID,
      p_motivo: MOTIVO,
    });
  });

  it("envía p_motivo null cuando fallar o cancelar no reciben motivo", async () => {
    const { cliente, rpc } = crearCliente();
    rpc
      .mockResolvedValueOnce({ data: { resultado: "fallida", fallida_en: EXPIRA }, error: null })
      .mockResolvedValueOnce({ data: { resultado: "cancelada", cancelada_en: EXPIRA }, error: null });
    const backend = crearBackendSupabaseRecuperacionAdmin(cliente);

    await backend.fallar(PROCESO_ID);
    await backend.cancelar(PROCESO_ID);

    expect(rpc).toHaveBeenNthCalledWith(1, "admin_recuperacion_fallar", {
      p_proceso_id: PROCESO_ID,
      p_motivo: null,
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "admin_recuperacion_cancelar", {
      p_proceso_id: PROCESO_ID,
      p_motivo: null,
    });
  });

  it("completa el proceso por RPC y valida la respuesta", async () => {
    const { cliente, rpc } = crearCliente();
    rpc.mockResolvedValue({ data: { resultado: "completado", completada_en: EXPIRA }, error: null });
    const backend = crearBackendSupabaseRecuperacionAdmin(cliente);

    await expect(backend.completar(PROCESO_ID)).resolves.toEqual({
      ok: true,
      data: { resultado: "completado", completada_en: EXPIRA },
    });
    expect(rpc).toHaveBeenCalledWith("admin_recuperacion_completar", {
      p_proceso_id: PROCESO_ID,
    });
  });

  it("cancela el proceso por RPC con motivo y valida la respuesta", async () => {
    const { cliente, rpc } = crearCliente();
    rpc.mockResolvedValue({ data: { resultado: "cancelada", cancelada_en: EXPIRA }, error: null });
    const backend = crearBackendSupabaseRecuperacionAdmin(cliente);

    await expect(backend.cancelar(PROCESO_ID, MOTIVO)).resolves.toEqual({
      ok: true,
      data: { resultado: "cancelada", cancelada_en: EXPIRA },
    });
    expect(rpc).toHaveBeenCalledWith("admin_recuperacion_cancelar", {
      p_proceso_id: PROCESO_ID,
      p_motivo: MOTIVO,
    });
  });

  it("revoca sesiones por RPC y exige un entero no negativo", async () => {
    const { cliente, rpc } = crearCliente();
    rpc.mockResolvedValue({ data: 3, error: null });
    const backend = crearBackendSupabaseRecuperacionAdmin(cliente);

    await expect(backend.revocarSesiones(USER_ID)).resolves.toEqual({ ok: true, data: 3 });
    expect(rpc).toHaveBeenCalledWith("admin_recuperacion_revocar_sesiones", {
      p_user_id: USER_ID,
    });

    rpc.mockResolvedValueOnce({ data: 0, error: null });
    await expect(backend.revocarSesiones(USER_ID)).resolves.toEqual({ ok: true, data: 0 });

    for (const invalido of [-1, 1.5, "3", null]) {
      rpc.mockResolvedValueOnce({ data: invalido, error: null });
      await expect(backend.revocarSesiones(USER_ID)).resolves.toEqual({
        ok: false,
        error: { tipo: "respuesta_invalida" },
      });
    }
  });

  it("verifica si el email es administrativo por RPC y valida booleano", async () => {
    const { cliente, rpc } = crearCliente();
    rpc.mockResolvedValue({ data: true, error: null });
    const backend = crearBackendSupabaseRecuperacionAdmin(cliente);

    await expect(backend.esEmailAdministrativo("admin@club.org")).resolves.toEqual({
      ok: true,
      data: true,
    });
    expect(rpc).toHaveBeenCalledWith("admin_recuperacion_email_es_admin", {
      p_email: "admin@club.org",
    });

    rpc.mockResolvedValueOnce({ data: false, error: null });
    await expect(backend.esEmailAdministrativo("socio@club.org")).resolves.toEqual({
      ok: true,
      data: false,
    });
  });

  it("mapea error de verificación de email a db", async () => {
    const { cliente, rpc } = crearCliente();
    const backend = crearBackendSupabaseRecuperacionAdmin(cliente);

    rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "permiso denegado" },
    });
    await expect(backend.esEmailAdministrativo("admin@club.org")).resolves.toEqual({
      ok: false,
      error: { tipo: "db", codigo: "42501" },
    });

    rpc.mockRejectedValueOnce(new Error("excepción de red"));
    await expect(backend.esEmailAdministrativo("admin@club.org")).resolves.toEqual({
      ok: false,
      error: { tipo: "db" },
    });
  });

  it("actualiza la contraseña con el cliente admin de Auth", async () => {
    const { cliente, updateUserById } = crearCliente();
    updateUserById.mockResolvedValue({ data: { user: { id: USER_ID } }, error: null });
    const backend = crearBackendSupabaseRecuperacionAdmin(cliente);

    await expect(
      backend.actualizarContrasena(USER_ID, "ClaveNueva1"),
    ).resolves.toEqual({ ok: true, data: undefined });
    expect(updateUserById).toHaveBeenCalledWith(USER_ID, { password: "ClaveNueva1" });
  });

  it("mapea errores de Auth al actualizar la contraseña sin exponer el mensaje", async () => {
    const { cliente, updateUserById } = crearCliente();
    const backend = crearBackendSupabaseRecuperacionAdmin(cliente);

    updateUserById.mockResolvedValue({
      data: { user: null },
      error: { code: "same_password", status: 400, message: "token secreto" },
    });
    await expect(backend.actualizarContrasena(USER_ID, "ClaveNueva1")).resolves.toEqual({
      ok: false,
      error: { tipo: "auth", codigo: "same_password", estado: 400 },
    });

    updateUserById.mockResolvedValue({ data: { user: null }, error: { message: "Error" } });
    await expect(backend.actualizarContrasena(USER_ID, "ClaveNueva1")).resolves.toEqual({
      ok: false,
      error: { tipo: "auth", codigo: undefined, estado: undefined },
    });

    updateUserById.mockRejectedValue(new Error("red con contraseña secreta"));
    await expect(backend.actualizarContrasena(USER_ID, "ClaveNueva1")).resolves.toEqual({
      ok: false,
      error: { tipo: "auth" },
    });
  });

  it("mapea errores de RPC a db con código seguro", async () => {
    const { cliente, rpc } = crearCliente();
    const backend = crearBackendSupabaseRecuperacionAdmin(cliente);

    rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "permiso denegado con detalle interno" },
    });
    await expect(backend.consultar(HASH)).resolves.toEqual({
      ok: false,
      error: { tipo: "db", codigo: "42501" },
    });

    rpc.mockResolvedValueOnce({ data: null, error: "error plano" });
    await expect(backend.consultar(HASH)).resolves.toEqual({
      ok: false,
      error: { tipo: "db" },
    });

    rpc.mockRejectedValueOnce(new Error("excepción de red"));
    await expect(backend.consultar(HASH)).resolves.toEqual({
      ok: false,
      error: { tipo: "db" },
    });
  });

  it.each([
    ["UUID inválido", { resultado: "creado", proceso_id: "no-uuid", expira_en: EXPIRA }],
    ["fecha inválida", { resultado: "creado", proceso_id: PROCESO_ID, expira_en: "no-fecha" }],
    ["resultado desconocido", { resultado: "otro" }],
    ["respuesta nula", null],
    ["objeto vacío", {}],
  ])("rechaza respuestas de RPC inválidas: %s", async (_caso, data) => {
    const { cliente, rpc } = crearCliente();
    rpc.mockResolvedValue({ data, error: null });
    const backend = crearBackendSupabaseRecuperacionAdmin(cliente);

    await expect(
      backend.solicitar({ email: "admin@club.org", tokenHash: HASH }),
    ).resolves.toEqual({
      ok: false,
      error: { tipo: "respuesta_invalida" },
    });
  });
});
