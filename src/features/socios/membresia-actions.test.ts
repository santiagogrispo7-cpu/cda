import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  CONFIRMACION_MEMBRESIA_OBLIGATORIA,
  MOTIVO_MEMBRESIA_LARGO,
  MOTIVO_MEMBRESIA_OBLIGATORIO,
} from "./membresia-schema";
import { cambiarEstadoMembresiaAction } from "./membresia-actions";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

const createClientMock = vi.mocked(createClient);
const revalidatePathMock = vi.mocked(revalidatePath);
const SOCIO_ID = "8f6d1c2a-3b4e-4f5a-9b6c-7d8e9f0a1b2c";
const MENSAJE_GENERAL =
  "No se pudo actualizar la membresía. Intentá nuevamente en unos minutos.";

type MockAdminOptions = {
  role?: string | null;
  claims?: unknown;
  claimsError?: unknown;
  bloqueoData?: unknown;
  bloqueoError?: unknown;
  bloqueoRejects?: boolean;
  rpcError?: unknown;
  rpcData?: unknown;
  rpcRejects?: boolean;
};

function mockAdmin(options: MockAdminOptions = {}) {
  const role = options.role === undefined ? "admin_general" : options.role;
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

  const rpc = vi.fn().mockImplementation(async (name: string, args?: Record<string, unknown>) => {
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

    if (name === "cambiar_estado_membresia") {
      if (options.rpcRejects) throw new Error("token secreto de base");
      if (options.rpcError !== undefined) {
        return { data: null, error: options.rpcError };
      }
      return {
        data: options.rpcData !== undefined ? options.rpcData : args?.p_estado,
        error: null,
      };
    }

    return { data: null, error: null };
  });

  createClientMock.mockResolvedValue({ auth: { getClaims }, rpc } as never);
  return { rpc, getClaims };
}

function makeFormData(fields: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.set(key, value);
  }
  return formData;
}

function formActiva(overrides: Record<string, string> = {}) {
  return makeFormData({
    socioId: SOCIO_ID,
    estado: "activa",
    motivo: "",
    confirmado: "false",
    ...overrides,
  });
}

function formInactiva(overrides: Record<string, string> = {}) {
  return makeFormData({
    socioId: SOCIO_ID,
    estado: "inactiva",
    motivo: "Decisión de la comisión directiva",
    confirmado: "true",
    ...overrides,
  });
}

function formBaja(overrides: Record<string, string> = {}) {
  return makeFormData({
    socioId: SOCIO_ID,
    estado: "baja",
    motivo: "Baja solicitada por el socio",
    confirmado: "true",
    ...overrides,
  });
}

describe("cambiarEstadoMembresiaAction: validación", () => {
  beforeEach(() => {
    createClientMock.mockReset();
    revalidatePathMock.mockReset();
  });

  it("rechaza un socio inválido antes de consultar Supabase", async () => {
    const result = await cambiarEstadoMembresiaAction(null, formActiva({ socioId: "no-es-uuid" }));

    expect(result).toEqual({ ok: false, message: "Socio inválido." });
    expect(createClientMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it.each(["aprobada", "pendiente", "", "suspendida"])(
    "rechaza el estado de membresía inválido %j",
    async (estado) => {
      const result = await cambiarEstadoMembresiaAction(null, formActiva({ estado }));

      expect(result).toEqual({ ok: false, message: "Estado de membresía inválido." });
      expect(createClientMock).not.toHaveBeenCalled();
      expect(revalidatePathMock).not.toHaveBeenCalled();
    },
  );

  it.each(["inactiva", "baja"])(
    "exige motivo para %s antes de consultar Supabase",
    async (estado) => {
      const result = await cambiarEstadoMembresiaAction(
        null,
        makeFormData({
          socioId: SOCIO_ID,
          estado,
          motivo: "   ",
          confirmado: "true",
        }),
      );

      expect(result).toEqual({
        ok: false,
        message: MOTIVO_MEMBRESIA_OBLIGATORIO,
        fieldErrors: { motivo: MOTIVO_MEMBRESIA_OBLIGATORIO },
      });
      expect(createClientMock).not.toHaveBeenCalled();
      expect(revalidatePathMock).not.toHaveBeenCalled();
    },
  );

  it.each(["inactiva", "baja"])(
    "exige confirmación explícita para %s aunque haya motivo",
    async (estado) => {
      const result = await cambiarEstadoMembresiaAction(
        null,
        makeFormData({
          socioId: SOCIO_ID,
          estado,
          motivo: "Motivo válido",
          confirmado: "false",
        }),
      );

      expect(result).toEqual({
        ok: false,
        message: CONFIRMACION_MEMBRESIA_OBLIGATORIA,
        fieldErrors: { confirmado: CONFIRMACION_MEMBRESIA_OBLIGATORIA },
      });
      expect(createClientMock).not.toHaveBeenCalled();
      expect(revalidatePathMock).not.toHaveBeenCalled();
    },
  );

  it("informa ambos errores cuando falta motivo y confirmación", async () => {
    const result = await cambiarEstadoMembresiaAction(
      null,
      makeFormData({
        socioId: SOCIO_ID,
        estado: "baja",
        motivo: "",
        confirmado: "1",
      }),
    );

    expect(result).toEqual({
      ok: false,
      message: MOTIVO_MEMBRESIA_OBLIGATORIO,
      fieldErrors: {
        motivo: MOTIVO_MEMBRESIA_OBLIGATORIO,
        confirmado: CONFIRMACION_MEMBRESIA_OBLIGATORIA,
      },
    });
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("limita el motivo a 300 caracteres", async () => {
    const result = await cambiarEstadoMembresiaAction(
      null,
      formBaja({ motivo: "x".repeat(301) }),
    );

    expect(result).toEqual({
      ok: false,
      message: MOTIVO_MEMBRESIA_LARGO,
      fieldErrors: { motivo: MOTIVO_MEMBRESIA_LARGO },
    });
    expect(createClientMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });
});

describe("cambiarEstadoMembresiaAction: autorización", () => {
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
    "rechaza el cambio de membresía cuando el rol es %s",
    async (role) => {
      const { rpc } = mockAdmin({ role });

      const result = await cambiarEstadoMembresiaAction(null, formInactiva());

      expect(result).toEqual({ ok: false, message: "No autorizado." });
      expect(rpc).not.toHaveBeenCalled();
      expect(revalidatePathMock).not.toHaveBeenCalled();
    },
  );

  it("rechaza cuando falta el rol en app_metadata", async () => {
    const { rpc } = mockAdmin({ role: null });

    const result = await cambiarEstadoMembresiaAction(null, formInactiva());

    expect(result).toEqual({ ok: false, message: "No autorizado." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rechaza cuando getClaims devuelve un error", async () => {
    const { rpc } = mockAdmin({ claimsError: { message: "sesión inválida" } });

    const result = await cambiarEstadoMembresiaAction(null, formInactiva());

    expect(result).toEqual({ ok: false, message: "No autorizado." });
    expect(rpc).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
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
      { claims: { sub: "admin-id", amr: [], app_metadata: { role: "admin_general" } } },
    ],
    ["una sesión ausente", { claims: { sub: "admin-id", amr: null } }],
  ])("rechaza el cambio con %s sin llamar a la RPC de membresía", async (_caso, options) => {
    const { rpc } = mockAdmin(options);

    const result = await cambiarEstadoMembresiaAction(null, formActiva());

    expect(result).toEqual({ ok: false, message: "No autorizado." });
    expect(rpc).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("rechaza cuando el acceso administrativo está bloqueado", async () => {
    const { rpc } = mockAdmin({ bloqueoData: true });

    const result = await cambiarEstadoMembresiaAction(null, formInactiva());

    expect(result).toEqual({ ok: false, message: "No autorizado." });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it.each([
    ["un error de la RPC de bloqueo", { bloqueoError: { message: "token secreto", status: 500 } }],
    ["una respuesta no booleana", { bloqueoData: null }],
    ["una excepción de la RPC de bloqueo", { bloqueoRejects: true }],
  ])("rechaza el cambio ante %s sin ejecutar la RPC de membresía", async (_caso, options) => {
    const { rpc } = mockAdmin(options);

    const result = await cambiarEstadoMembresiaAction(null, formBaja());

    expect(result).toEqual({ ok: false, message: "No autorizado." });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(revalidatePathMock).not.toHaveBeenCalled();
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });
});

describe("cambiarEstadoMembresiaAction: transiciones y auditoría", () => {
  beforeEach(() => {
    createClientMock.mockReset();
    revalidatePathMock.mockReset();
  });

  it.each(["admin_general", "admin_socios"])(
    "activa la membresía con el rol %s sin exigir motivo",
    async (role) => {
      const { rpc } = mockAdmin({ role });

      const result = await cambiarEstadoMembresiaAction(null, formActiva());

      expect(result).toEqual({
        ok: true,
        message: "Membresía activada.",
        estado: "activa",
      });
      expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
      expect(rpc).toHaveBeenNthCalledWith(2, "cambiar_estado_membresia", {
        p_socio_id: SOCIO_ID,
        p_estado: "activa",
        p_motivo: null,
      });
      expect(revalidatePathMock).toHaveBeenCalledTimes(2);
      expect(revalidatePathMock).toHaveBeenNthCalledWith(1, "/admin/socios");
      expect(revalidatePathMock).toHaveBeenNthCalledWith(2, `/admin/socios/${SOCIO_ID}`);
    },
  );

  it("envía el motivo opcional normalizado al activar", async () => {
    const { rpc } = mockAdmin();

    const result = await cambiarEstadoMembresiaAction(
      null,
      formActiva({ motivo: "  regularización de la situación  " }),
    );

    expect(result).toEqual({
      ok: true,
      message: "Membresía activada.",
      estado: "activa",
    });
    expect(rpc).toHaveBeenCalledWith("cambiar_estado_membresia", {
      p_socio_id: SOCIO_ID,
      p_estado: "activa",
      p_motivo: "regularización de la situación",
    });
  });

  it("inactiva la membresía con motivo normalizado y confirmación", async () => {
    const { rpc } = mockAdmin();

    const result = await cambiarEstadoMembresiaAction(
      null,
      formInactiva({ motivo: "  Decisión de la comisión directiva  " }),
    );

    expect(result).toEqual({
      ok: true,
      message: "Membresía inactivada.",
      estado: "inactiva",
    });
    expect(rpc).toHaveBeenCalledWith("cambiar_estado_membresia", {
      p_socio_id: SOCIO_ID,
      p_estado: "inactiva",
      p_motivo: "Decisión de la comisión directiva",
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/admin/socios");
    expect(revalidatePathMock).toHaveBeenCalledWith(`/admin/socios/${SOCIO_ID}`);
  });

  it("da de baja la membresía con motivo normalizado y confirmación", async () => {
    const { rpc } = mockAdmin();

    const result = await cambiarEstadoMembresiaAction(
      null,
      formBaja({ motivo: "  Baja solicitada por el socio  " }),
    );

    expect(result).toEqual({
      ok: true,
      message: "Membresía dada de baja.",
      estado: "baja",
    });
    expect(rpc).toHaveBeenCalledWith("cambiar_estado_membresia", {
      p_socio_id: SOCIO_ID,
      p_estado: "baja",
      p_motivo: "Baja solicitada por el socio",
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/admin/socios");
    expect(revalidatePathMock).toHaveBeenCalledWith(`/admin/socios/${SOCIO_ID}`);
  });

  it("permite reactivar una membresía dada de baja", async () => {
    const { rpc } = mockAdmin();

    const result = await cambiarEstadoMembresiaAction(
      null,
      formActiva({ motivo: "Reincorporación aprobada" }),
    );

    expect(result).toEqual({
      ok: true,
      message: "Membresía activada.",
      estado: "activa",
    });
    expect(rpc).toHaveBeenCalledWith("cambiar_estado_membresia", {
      p_socio_id: SOCIO_ID,
      p_estado: "activa",
      p_motivo: "Reincorporación aprobada",
    });
  });
});

describe("cambiarEstadoMembresiaAction: errores de RPC y respuestas inesperadas", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    revalidatePathMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it.each([
    ["No autorizado", "No autorizado."],
    ["El motivo es demasiado largo", MOTIVO_MEMBRESIA_LARGO],
    [
      "El motivo es obligatorio para inactivar o dar de baja una membresía",
      MOTIVO_MEMBRESIA_OBLIGATORIO,
    ],
    [
      "La solicitud no está aprobada o no tiene membresía asignada",
      "Solo los socios con solicitud aprobada pueden tener membresía.",
    ],
    [
      "La membresía ya se encuentra en ese estado",
      "La membresía ya se encuentra en ese estado.",
    ],
    ["Socio no encontrado", "El socio ya no existe."],
    [
      "El estado de membresía cambió durante la operación",
      "El estado de membresía cambió mientras se guardaba. Recargá la ficha e intentá nuevamente.",
    ],
    ["deadlock detected", MENSAJE_GENERAL],
    ["", MENSAJE_GENERAL],
  ])("traduce el error de la RPC %j a un mensaje seguro", async (rpcMessage, expected) => {
    mockAdmin({ rpcError: { message: rpcMessage } });

    const result = await cambiarEstadoMembresiaAction(null, formInactiva());

    expect(result).toEqual({ ok: false, message: expected });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("responde con un mensaje seguro si el error no tiene mensaje", async () => {
    mockAdmin({ rpcError: "fallo desconocido" });

    const result = await cambiarEstadoMembresiaAction(null, formInactiva());

    expect(result).toEqual({ ok: false, message: MENSAJE_GENERAL });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("no revalida ni confirma éxito si la RPC devuelve un estado distinto al solicitado", async () => {
    mockAdmin({ rpcData: "inactiva" });

    const result = await cambiarEstadoMembresiaAction(null, formBaja());

    expect(result).toEqual({ ok: false, message: MENSAJE_GENERAL });
    expect(revalidatePathMock).not.toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it.each([null, "aprobada", "suspendida", true])(
    "no revalida ni confirma éxito si la RPC devuelve %j",
    async (rpcData) => {
      mockAdmin({ rpcData });

      const result = await cambiarEstadoMembresiaAction(null, formActiva());

      expect(result).toEqual({ ok: false, message: MENSAJE_GENERAL });
      expect(revalidatePathMock).not.toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalled();
    },
  );

  it("captura excepciones de la RPC sin filtrar detalles ni revalidar", async () => {
    mockAdmin({ rpcRejects: true });

    const result = await cambiarEstadoMembresiaAction(null, formInactiva());

    expect(result).toEqual({ ok: false, message: MENSAJE_GENERAL });
    expect(revalidatePathMock).not.toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalled();
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
  });
});
