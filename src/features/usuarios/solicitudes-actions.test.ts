import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  aprobarSolicitudAction,
  reabrirSolicitudAction,
  rechazarSolicitudAction,
} from "./solicitudes-actions";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);
const revalidatePathMock = vi.mocked(revalidatePath);
const SOCIO_ID = "8f6d1c2a-3b4e-4f5a-9b6c-7d8e9f0a1b2c";

function mockAdmin(
  options: {
    role?: string | null;
    rpcError?: unknown;
    resultData?: unknown;
    claims?: unknown;
    claimsError?: unknown;
    bloqueoData?: unknown;
    bloqueoError?: unknown;
    bloqueoRejects?: boolean;
  } = {},
) {
  const role = options.role === undefined ? "admin_general" : options.role;
  const rpc = vi.fn().mockImplementation(async (name: string) => {
    if (name === "acceso_administrativo_bloqueado") {
      if (options.bloqueoRejects) throw new Error("fallo con token secreto");
      if (options.bloqueoError !== undefined) {
        return { data: null, error: options.bloqueoError };
      }
      return {
        data: options.bloqueoData === undefined ? false : options.bloqueoData,
        error: null,
      };
    }

    if (options.rpcError) return { data: null, error: options.rpcError };
    if (options.resultData !== undefined) return { data: options.resultData, error: null };
    if (name === "aprobar_solicitud") return { data: "aprobada", error: null };
    if (name === "rechazar_solicitud") return { data: "rechazada", error: null };
    return { data: null, error: null };
  });
  const getClaims = vi.fn().mockResolvedValue(
    options.claimsError
      ? { data: null, error: options.claimsError }
      : {
          data: {
            claims:
              options.claims !== undefined
                ? options.claims
                : {
                    sub: "admin-id",
                    amr: [{ method: "password" }],
                    app_metadata: role === null ? {} : { role },
                  },
          },
          error: null,
        },
  );

  createClientMock.mockResolvedValue({ rpc, auth: { getClaims } } as never);
  return { rpc, getClaims };
}

function makeFormData(fields: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

describe("acciones de solicitudes de socios", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    revalidatePathMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it.each(["admin_contenido", "socio", "admin", "contadora", "secretaria", "desconocido"])(
    "rechaza aprobar, rechazar y reabrir cuando el rol es %s",
    async (role) => {
      const { rpc } = mockAdmin({ role });
      const aprobarForm = new FormData();
      aprobarForm.set("socioId", SOCIO_ID);

      const aprobar = await aprobarSolicitudAction(null, aprobarForm);
      expect(aprobar).toEqual({ ok: false, message: "No autorizado." });

      const rechazarForm = new FormData();
      rechazarForm.set("socioId", SOCIO_ID);
      rechazarForm.set("motivo", "no corresponde");

      const rechazar = await rechazarSolicitudAction(null, rechazarForm);
      expect(rechazar).toEqual({ ok: false, message: "No autorizado." });

      const reabrirForm = makeFormData({
        socioId: SOCIO_ID,
        motivo: "documentación completa",
      });
      const reabrir = await reabrirSolicitudAction(null, reabrirForm);
      expect(reabrir).toEqual({ ok: false, message: "No autorizado." });

      expect(rpc).not.toHaveBeenCalled();
      expect(revalidatePathMock).not.toHaveBeenCalled();
    },
  );

  it("rechaza cuando falta el rol en app_metadata", async () => {
    const { rpc } = mockAdmin({ role: null });
    const formData = new FormData();
    formData.set("socioId", SOCIO_ID);

    const result = await aprobarSolicitudAction(null, formData);

    expect(result).toEqual({ ok: false, message: "No autorizado." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rechaza aprobar, rechazar y reabrir si el acceso administrativo está bloqueado", async () => {
    const { rpc } = mockAdmin({ bloqueoData: true });
    const aprobarForm = new FormData();
    aprobarForm.set("socioId", SOCIO_ID);
    const rechazarForm = new FormData();
    rechazarForm.set("socioId", SOCIO_ID);
    rechazarForm.set("motivo", "no corresponde");
    const reabrirForm = makeFormData({
      socioId: SOCIO_ID,
      motivo: "documentación completa",
    });

    await expect(aprobarSolicitudAction(null, aprobarForm)).resolves.toEqual({
      ok: false,
      message: "No autorizado.",
    });
    await expect(rechazarSolicitudAction(null, rechazarForm)).resolves.toEqual({
      ok: false,
      message: "No autorizado.",
    });
    await expect(reabrirSolicitudAction(null, reabrirForm)).resolves.toEqual({
      ok: false,
      message: "No autorizado.",
    });

    expect(rpc).toHaveBeenCalledTimes(3);
    expect(rpc.mock.calls.every(([name]) => name === "acceso_administrativo_bloqueado")).toBe(
      true,
    );
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it.each([
    [
      "un error de la RPC de bloqueo",
      { bloqueoError: { message: "token secreto", status: 500, code: "unexpected" } },
    ],
    ["una respuesta no booleana", { bloqueoData: null }],
    ["una respuesta de texto", { bloqueoData: "false" }],
    ["una excepción de la RPC de bloqueo", { bloqueoRejects: true }],
  ])("rechaza las acciones ante %s sin ejecutar RPC administrativas", async (_caso, options) => {
    const { rpc } = mockAdmin(options);
    const aprobarForm = new FormData();
    aprobarForm.set("socioId", SOCIO_ID);
    const rechazarForm = new FormData();
    rechazarForm.set("socioId", SOCIO_ID);
    rechazarForm.set("motivo", "no corresponde");
    const reabrirForm = makeFormData({
      socioId: SOCIO_ID,
      motivo: "documentación completa",
    });

    await expect(aprobarSolicitudAction(null, aprobarForm)).resolves.toEqual({
      ok: false,
      message: "No autorizado.",
    });
    await expect(rechazarSolicitudAction(null, rechazarForm)).resolves.toEqual({
      ok: false,
      message: "No autorizado.",
    });
    await expect(reabrirSolicitudAction(null, reabrirForm)).resolves.toEqual({
      ok: false,
      message: "No autorizado.",
    });

    expect(rpc).toHaveBeenCalledTimes(3);
    expect(rpc.mock.calls.every(([name]) => name === "acceso_administrativo_bloqueado")).toBe(
      true,
    );
    expect(revalidatePathMock).not.toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalled();
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });

  it("rechaza cuando getClaims devuelve un error", async () => {
    const { rpc } = mockAdmin({ claimsError: { message: "sesión inválida" } });
    const formData = new FormData();
    formData.set("socioId", SOCIO_ID);

    const result = await aprobarSolicitudAction(null, formData);

    expect(result).toEqual({ ok: false, message: "No autorizado." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    [
      "una sesión de recuperación",
      {
        claims: {
          sub: "admin-id",
          amr: [{ method: "recovery" }],
          app_metadata: { role: "admin_general" },
        },
      },
    ],
    [
      "una AMR inválida",
      {
        claims: {
          sub: "admin-id",
          amr: [],
          app_metadata: { role: "admin_general" },
        },
      },
    ],
    [
      "una AMR malformada",
      {
        claims: {
          sub: "admin-id",
          amr: [null],
          app_metadata: { role: "admin_general" },
        },
      },
    ],
  ])(
    "rechaza aprobar, rechazar y reabrir con %s sin llamar a la RPC",
    async (_caso, options) => {
      const { rpc } = mockAdmin(options);
      const aprobarForm = new FormData();
      aprobarForm.set("socioId", SOCIO_ID);
      const rechazarForm = new FormData();
      rechazarForm.set("socioId", SOCIO_ID);
      rechazarForm.set("motivo", "no corresponde");
      const reabrirForm = makeFormData({
        socioId: SOCIO_ID,
        motivo: "documentación completa",
      });

      await expect(aprobarSolicitudAction(null, aprobarForm)).resolves.toEqual({
        ok: false,
        message: "No autorizado.",
      });
      await expect(rechazarSolicitudAction(null, rechazarForm)).resolves.toEqual({
        ok: false,
        message: "No autorizado.",
      });
      await expect(reabrirSolicitudAction(null, reabrirForm)).resolves.toEqual({
        ok: false,
        message: "No autorizado.",
      });
      expect(rpc).not.toHaveBeenCalled();
      expect(revalidatePathMock).not.toHaveBeenCalled();
    },
  );

  it.each(["admin_general", "admin_socios"])(
    "permite aprobar, rechazar y reabrir con el rol %s",
    async (role) => {
      const { rpc } = mockAdmin({ role });
      const aprobarForm = new FormData();
      aprobarForm.set("socioId", SOCIO_ID);

      const aprobar = await aprobarSolicitudAction(null, aprobarForm);
      expect(aprobar).toEqual({ ok: true, message: "Solicitud aprobada." });
      expect(rpc).toHaveBeenCalledWith("aprobar_solicitud", { p_socio_id: SOCIO_ID });

      const rechazarForm = new FormData();
      rechazarForm.set("socioId", SOCIO_ID);

      const rechazar = await rechazarSolicitudAction(null, rechazarForm);
      expect(rechazar).toEqual({ ok: true, message: "Solicitud rechazada." });
      expect(rpc).toHaveBeenCalledWith("rechazar_solicitud", {
        p_socio_id: SOCIO_ID,
        p_motivo: null,
      });

      const reabrirForm = makeFormData({
        socioId: SOCIO_ID,
        motivo: "  documentación completa  ",
      });
      const reabrir = await reabrirSolicitudAction(null, reabrirForm);
      expect(reabrir).toEqual({ ok: true, message: "Solicitud reabierta." });
      expect(rpc).toHaveBeenCalledWith("reabrir_solicitud_admin", {
        p_socio_id: SOCIO_ID,
        p_motivo: "documentación completa",
      });
      expect(revalidatePathMock).toHaveBeenCalledTimes(5);
      expect(revalidatePathMock.mock.calls).toEqual([
        ["/admin/solicitudes"],
        ["/admin/socios"],
        [`/admin/socios/${SOCIO_ID}`],
        ["/admin/solicitudes"],
        ["/admin/solicitudes"],
      ]);
    },
  );

  it("aprueba mediante la RPC y revalida solicitudes, listado y ficha del socio", async () => {
    const { rpc } = mockAdmin();
    const formData = new FormData();
    formData.set("socioId", SOCIO_ID);

    const result = await aprobarSolicitudAction(null, formData);

    expect(result).toEqual({ ok: true, message: "Solicitud aprobada." });
    expect(rpc).toHaveBeenCalledWith("aprobar_solicitud", { p_socio_id: SOCIO_ID });
    expect(revalidatePathMock).toHaveBeenCalledTimes(3);
    expect(revalidatePathMock).toHaveBeenNthCalledWith(1, "/admin/solicitudes");
    expect(revalidatePathMock).toHaveBeenNthCalledWith(2, "/admin/socios");
    expect(revalidatePathMock).toHaveBeenNthCalledWith(3, `/admin/socios/${SOCIO_ID}`);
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

    expect(result).toEqual({
      ok: false,
      message: "El motivo es demasiado largo (máximo 300 caracteres).",
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });
});

describe("reabrirSolicitudAction", () => {
  beforeEach(() => {
    createClientMock.mockReset();
    revalidatePathMock.mockReset();
  });

  it("valida el identificador antes de llamar a Supabase", async () => {
    const formData = makeFormData({
      socioId: "no-es-un-uuid",
      motivo: "regulariza documentación",
    });

    const result = await reabrirSolicitudAction(null, formData);

    expect(result).toEqual({ ok: false, message: "Solicitud inválida." });
    expect(createClientMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("valida el identificador aunque falte el motivo", async () => {
    const formData = makeFormData({ socioId: "no-es-un-uuid", motivo: "" });

    const result = await reabrirSolicitudAction(null, formData);

    expect(result).toEqual({ ok: false, message: "Solicitud inválida." });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it.each(["", "   "])(
    "exige un motivo de reapertura no vacío (%j)",
    async (motivo) => {
      const formData = makeFormData({ socioId: SOCIO_ID, motivo });

      const result = await reabrirSolicitudAction(null, formData);

      expect(result).toEqual({
        ok: false,
        message: "El motivo de reapertura es obligatorio.",
        fieldErrors: { motivo: "El motivo de reapertura es obligatorio." },
      });
      expect(createClientMock).not.toHaveBeenCalled();
    },
  );

  it("exige que el motivo no supere los 300 caracteres", async () => {
    const formData = makeFormData({ socioId: SOCIO_ID, motivo: "x".repeat(301) });

    const result = await reabrirSolicitudAction(null, formData);

    expect(result).toEqual({
      ok: false,
      message: "El motivo es demasiado largo (máximo 300 caracteres).",
      fieldErrors: { motivo: "El motivo es demasiado largo (máximo 300 caracteres)." },
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("envía el motivo normalizado a la RPC y revalida el panel", async () => {
    const { rpc } = mockAdmin();

    const result = await reabrirSolicitudAction(
      null,
      makeFormData({
        socioId: SOCIO_ID,
        motivo: "  El socio regularizó la documentación  ",
      }),
    );

    expect(result).toEqual({ ok: true, message: "Solicitud reabierta." });
    expect(rpc).toHaveBeenCalledWith("reabrir_solicitud_admin", {
      p_socio_id: SOCIO_ID,
      p_motivo: "El socio regularizó la documentación",
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/admin/solicitudes");
  });

  it.each([
    [
      "No autorizado",
      "No autorizado.",
    ],
    [
      "El motivo de reapertura es obligatorio",
      "El motivo de reapertura es obligatorio.",
    ],
    [
      "El motivo es demasiado largo",
      "El motivo es demasiado largo (máximo 300 caracteres).",
    ],
    [
      "No podés reabrir tu propia solicitud",
      "No podés reabrir tu propia solicitud.",
    ],
    [
      "La solicitud no tiene una cuenta de usuario asociada",
      "No se puede reabrir la solicitud: no tiene una cuenta de usuario asociada.",
    ],
    [
      "El DNI ya no está disponible para reabrir la solicitud",
      "No se puede reabrir la solicitud: el DNI ya no está disponible.",
    ],
    [
      "Error inesperado de base",
      "No se pudo reabrir la solicitud. Puede que ya haya sido revisada.",
    ],
  ])("traduce el error de la RPC %j a un mensaje seguro", async (rpcMessage, expected) => {
    mockAdmin({ rpcError: { message: rpcMessage } });

    const result = await reabrirSolicitudAction(
      null,
      makeFormData({ socioId: SOCIO_ID, motivo: "regulariza documentación" }),
    );

    expect(result).toEqual({ ok: false, message: expected });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });
});

describe("errores de RPC de aprobación y rechazo", () => {
  beforeEach(() => {
    createClientMock.mockReset();
    revalidatePathMock.mockReset();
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
    expect(revalidatePathMock).not.toHaveBeenCalled();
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

  it("devuelve un mensaje seguro ante un error de RPC no mapeado", async () => {
    mockAdmin({ rpcError: { message: "deadlock detected" } });
    const formData = new FormData();
    formData.set("socioId", SOCIO_ID);

    const result = await aprobarSolicitudAction(null, formData);

    expect(result).toEqual({
      ok: false,
      message: "No se pudo aprobar la solicitud. Puede que ya haya sido revisada.",
    });
  });
});

describe("resultados tipados de aprobación y rechazo", () => {
  beforeEach(() => {
    createClientMock.mockReset();
    revalidatePathMock.mockReset();
  });

  it.each(["aprobar", "rechazar"] as const)(
    "informa y revalida si la RPC de %s devuelve una solicitud expirada",
    async (accion) => {
      mockAdmin({ resultData: "expirada" });
      const formData = new FormData();
      formData.set("socioId", SOCIO_ID);

      const result =
        accion === "aprobar"
          ? await aprobarSolicitudAction(null, formData)
          : await rechazarSolicitudAction(null, formData);

      expect(result).toEqual({
        ok: false,
        message:
          "La solicitud estaba vencida y quedó marcada como expirada. Recargá la lista para revisar su estado.",
      });
      expect(revalidatePathMock).toHaveBeenCalledTimes(1);
      expect(revalidatePathMock).toHaveBeenCalledWith("/admin/solicitudes");
    },
  );

  it.each([
    [
      "aprobar",
      "rechazada",
      "No se pudo aprobar la solicitud. Puede que ya haya sido revisada.",
    ],
    [
      "aprobar",
      "desconocida",
      "No se pudo aprobar la solicitud. Puede que ya haya sido revisada.",
    ],
    [
      "aprobar",
      null,
      "No se pudo aprobar la solicitud. Puede que ya haya sido revisada.",
    ],
    [
      "rechazar",
      "aprobada",
      "No se pudo rechazar la solicitud. Puede que ya haya sido revisada.",
    ],
    [
      "rechazar",
      "desconocida",
      "No se pudo rechazar la solicitud. Puede que ya haya sido revisada.",
    ],
    [
      "rechazar",
      null,
      "No se pudo rechazar la solicitud. Puede que ya haya sido revisada.",
    ],
  ])(
    "no revalida ni confirma éxito si %s recibe el resultado inesperado %j",
    async (accion, resultData, expectedMessage) => {
      mockAdmin({ resultData });
      const formData = new FormData();
      formData.set("socioId", SOCIO_ID);

      const result =
        accion === "aprobar"
          ? await aprobarSolicitudAction(null, formData)
          : await rechazarSolicitudAction(null, formData);

      expect(result).toEqual({ ok: false, message: expectedMessage });
      expect(revalidatePathMock).not.toHaveBeenCalled();
    },
  );
});
