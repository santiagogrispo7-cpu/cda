import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import AdminSolicitudesPage from "./page";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("@/features/usuarios/admin-solicitud-actions", () => ({
  AdminSolicitudActions: ({ socioId }: { socioId: string }) => (
    <div data-testid={`acciones-${socioId}`} />
  ),
}));

vi.mock("@/features/usuarios/admin-reabrir-solicitud", () => ({
  AdminReabrirSolicitud: ({ socioId }: { socioId: string }) => (
    <div data-testid={`reabrir-${socioId}`} />
  ),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

const createClientMock = vi.mocked(createClient);

const SOLICITUD_PENDIENTE = {
  id: "socio-1",
  nombre: "Ana",
  apellido: "Pérez",
  dni: "12345678",
  email: "ana@club.org",
  telefono: "1122334455",
  fecha_nacimiento: "1990-01-01",
  estado: "pendiente",
  motivo_rechazo: null,
};

const SOLICITUD_RECHAZADA = {
  id: "socio-2",
  nombre: "Bruno",
  apellido: "Gómez",
  dni: "23456789",
  email: "bruno@club.org",
  telefono: "1122334455",
  fecha_nacimiento: "1991-02-02",
  estado: "rechazada",
  motivo_rechazo: "Documentación incompleta",
};

const SOLICITUD_EXPIRADA = {
  id: "socio-3",
  nombre: "Carla",
  apellido: "Díaz",
  dni: "34567890",
  email: "carla@club.org",
  telefono: "1122334455",
  fecha_nacimiento: "1992-03-03",
  estado: "expirada",
  motivo_rechazo: null,
};

function mockSesion(
  options: {
    role?: string | null;
    claims?: unknown;
    claimsData?: { data: { claims: unknown } | null; error: unknown } | null;
    claimsError?: unknown;
    rpcError?: unknown;
    queryError?: unknown;
    data?: unknown;
    bloqueoData?: unknown;
    bloqueoError?: unknown;
    bloqueoRejects?: boolean;
  } = {},
) {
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

    return { data: null, error: options.rpcError ?? null };
  });

  const order = vi.fn().mockResolvedValue({
    data: options.queryError ? null : (options.data ?? [SOLICITUD_PENDIENTE]),
    error: options.queryError ?? null,
  });
  const inFilter = vi.fn().mockReturnValue({ order });
  const select = vi.fn().mockReturnValue({ in: inFilter });
  const from = vi.fn().mockReturnValue({ select });

  createClientMock.mockResolvedValue({ auth: { getClaims }, rpc, from } as never);
  return { getClaims, rpc, from, select, inFilter, order };
}

describe("AdminSolicitudesPage", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it.each(["admin_general", "admin_socios"])(
    "materializa vencidas y muestra las solicitudes pendientes para el rol %s",
    async (role) => {
      const { rpc, from, select, inFilter, order } = mockSesion({ role });

      const element = await AdminSolicitudesPage();
      render(element);

      expect(
        screen.getByRole("heading", { level: 1, name: "Solicitudes de socios" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: "Pendientes" })).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { level: 2, name: "Rechazadas y vencidas" }),
      ).toBeInTheDocument();
      expect(screen.getByText("Ana Pérez")).toBeInTheDocument();
      expect(screen.getByText("01/01/1990")).toBeInTheDocument();
      expect(screen.getByTestId("acciones-socio-1")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeInTheDocument();
      expect(screen.getByDisplayValue("admin")).toHaveAttribute("name", "destino");
      expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
      expect(rpc).toHaveBeenNthCalledWith(2, "materializar_reservas_vencidas");
      expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(from.mock.invocationCallOrder[0] ?? 0);
      expect(from).toHaveBeenCalledWith("socios");
      expect(select).toHaveBeenCalledWith(
        "id, nombre, apellido, dni, email, telefono, fecha_nacimiento, estado, motivo_rechazo",
      );
      expect(inFilter).toHaveBeenCalledWith("estado", ["pendiente", "rechazada", "expirada"]);
      expect(order).toHaveBeenCalledWith("created_at", { ascending: true });
    },
  );

  it("separa rechazadas y vencidas con su motivo y acción de reapertura", async () => {
    mockSesion({ data: [SOLICITUD_PENDIENTE, SOLICITUD_RECHAZADA, SOLICITUD_EXPIRADA] });

    const element = await AdminSolicitudesPage();
    render(element);

    expect(screen.getByTestId("acciones-socio-1")).toBeInTheDocument();
    expect(screen.queryByTestId("reabrir-socio-1")).not.toBeInTheDocument();

    expect(screen.getByText("Bruno Gómez")).toBeInTheDocument();
    expect(screen.getByText("Rechazada")).toBeInTheDocument();
    expect(screen.getByText("Motivo de rechazo: Documentación incompleta")).toBeInTheDocument();
    expect(screen.getByTestId("reabrir-socio-2")).toBeInTheDocument();

    expect(screen.getByText("Carla Díaz")).toBeInTheDocument();
    expect(screen.getByText("Expirada")).toBeInTheDocument();
    expect(
      screen.getByText("La reserva de DNI venció antes de la revisión."),
    ).toBeInTheDocument();
    expect(screen.getByTestId("reabrir-socio-3")).toBeInTheDocument();
  });

  it("muestra estados vacíos cuando no hay solicitudes para cada sección", async () => {
    mockSesion({ data: [] });

    const element = await AdminSolicitudesPage();
    render(element);

    expect(screen.getByText("Sin solicitudes pendientes")).toBeInTheDocument();
    expect(screen.getByText("Sin solicitudes para reabrir")).toBeInTheDocument();
  });

  it("muestra la sección vacía de pendientes si solo hay rechazadas o vencidas", async () => {
    mockSesion({ data: [SOLICITUD_RECHAZADA] });

    const element = await AdminSolicitudesPage();
    render(element);

    expect(screen.getByText("Sin solicitudes pendientes")).toBeInTheDocument();
    expect(screen.getByText("Bruno Gómez")).toBeInTheDocument();
    expect(screen.getByTestId("reabrir-socio-2")).toBeInTheDocument();
  });

  it.each(["admin_contenido", "socio", "admin", "contadora", "secretaria", "desconocido"])(
    "redirige al login administrativo si el rol es %s",
    async (role) => {
      const { rpc, from } = mockSesion({ role });

      await expect(AdminSolicitudesPage()).rejects.toThrow("REDIRECT:/admin/login");
      expect(rpc).not.toHaveBeenCalled();
      expect(from).not.toHaveBeenCalled();
    },
  );

  it("redirige si falta el rol en app_metadata", async () => {
    const { rpc, from } = mockSesion({ role: null });

    await expect(AdminSolicitudesPage()).rejects.toThrow("REDIRECT:/admin/login");
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it("redirige si getClaims devuelve un error", async () => {
    const { rpc, from } = mockSesion({ claimsError: { message: "sesión inválida" } });

    await expect(AdminSolicitudesPage()).rejects.toThrow("REDIRECT:/admin/login");
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it.each([
    [
      "una sesión de recuperación",
      { claims: { sub: "user-1", amr: [{ method: "recovery" }], app_metadata: { role: "admin_general" } } },
    ],
    [
      "una AMR inválida",
      { claims: { sub: "user-1", amr: [], app_metadata: { role: "admin_general" } } },
    ],
    ["una sesión ausente", { claimsData: { data: null, error: null } }],
  ])("redirige sin materializar ni consultar con %s", async (_caso, options) => {
    const { rpc, from } = mockSesion(options);

    await expect(AdminSolicitudesPage()).rejects.toThrow("REDIRECT:/admin/login");
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it("redirige al login sin materializar ni consultar si el acceso administrativo está bloqueado", async () => {
    const { rpc, from } = mockSesion({ bloqueoData: true });

    await expect(AdminSolicitudesPage()).rejects.toThrow("REDIRECT:/admin/login");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).not.toHaveBeenCalled();
  });

  it.each([
    [
      "un error de la RPC de bloqueo",
      { bloqueoError: { message: "token secreto", status: 500, code: "unexpected" } },
    ],
    ["una respuesta no booleana", { bloqueoData: null }],
    ["una respuesta de texto", { bloqueoData: "false" }],
    ["una excepción de la RPC de bloqueo", { bloqueoRejects: true }],
  ])(
    "redirige al login sin materializar ni consultar ante %s de la consulta de bloqueo",
    async (_caso, options) => {
      const { rpc, from } = mockSesion(options);

      await expect(AdminSolicitudesPage()).rejects.toThrow("REDIRECT:/admin/login");
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
      expect(from).not.toHaveBeenCalled();
      expect(consoleErrorSpy).toHaveBeenCalled();
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
    },
  );

  it("muestra el estado de error si falla la materialización sin consultar solicitudes", async () => {
    const { from } = mockSesion({ rpcError: { message: "error de base" } });

    const element = await AdminSolicitudesPage();
    render(element);

    expect(
      screen.getByText("No pudimos cargar las solicitudes. Intentá nuevamente en unos minutos."),
    ).toBeInTheDocument();
    expect(from).not.toHaveBeenCalled();
  });

  it("muestra el estado de error si falla la consulta de solicitudes", async () => {
    mockSesion({ queryError: { message: "error de base" } });

    const element = await AdminSolicitudesPage();
    render(element);

    expect(
      screen.getByText("No pudimos cargar las solicitudes. Intentá nuevamente en unos minutos."),
    ).toBeInTheDocument();
  });

  it("muestra el estado de error si las filas no tienen el formato esperado", async () => {
    mockSesion({ data: [{ id: "invalida" }] });

    const element = await AdminSolicitudesPage();
    render(element);

    expect(
      screen.getByText("No pudimos cargar las solicitudes. Intentá nuevamente en unos minutos."),
    ).toBeInTheDocument();
  });
});
