import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import SocioDetallePage from "./page";

const refreshMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND");
  }),
  useRouter: () => ({ refresh: refreshMock }),
}));

const createClientMock = vi.mocked(createClient);

const SOCIO_ID = "11111111-1111-4111-8111-111111111111";

const SOCIO_DETALLE = {
  id: SOCIO_ID,
  nombre: "Ana",
  apellido: "Pérez",
  dni: "12345678",
  fecha_nacimiento: "1990-01-01",
  telefono: "1122334455",
  email: "ana@club.org",
  rol: "socio",
  estado: "aprobada",
  membresia_estado: "activa",
  membresia_actualizada_en: "2026-12-22T14:15:00.000Z",
  membresia_actualizada_por: "admin-1",
  motivo_rechazo: null,
  revisado_en: "2026-12-21T12:00:00.000Z",
  confirmado_en: "2026-12-20T12:00:00.000Z",
  expira_en: null,
  created_at: "2026-12-20T11:00:00.000Z",
  updated_at: "2026-12-21T12:00:00.000Z",
};

const EVENTO_INACTIVACION = {
  id: 3,
  estado_anterior: "activa",
  estado_nuevo: "inactiva",
  actor_user_id: "admin-123",
  actor_tipo: "admin",
  motivo: "Decisión de la comisión directiva",
  creado_en: "2026-12-22T15:30:00.000Z",
};

const EVENTO_ACTIVACION_APROBACION = {
  id: 2,
  estado_anterior: null,
  estado_nuevo: "activa",
  actor_user_id: "admin-456",
  actor_tipo: "admin",
  motivo: "Activación automática al aprobar la solicitud",
  creado_en: "2026-12-21T12:00:00.000Z",
};

const EVENTO_INICIALIZACION_SISTEMA = {
  id: 1,
  estado_anterior: null,
  estado_nuevo: "activa",
  actor_user_id: null,
  actor_tipo: "sistema",
  motivo: null,
  creado_en: "2026-12-20T12:00:00.000Z",
};

function mockSesion(
  options: {
    role?: string | null;
    claims?: unknown;
    claimsData?: { data: { claims: unknown } | null; error: unknown } | null;
    claimsError?: unknown;
    bloqueoData?: unknown;
    bloqueoError?: unknown;
    bloqueoRejects?: boolean;
    materializacionError?: unknown;
    queryError?: unknown;
    data?: unknown;
    historialData?: unknown;
    historialError?: unknown;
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

    if (name === "materializar_reservas_vencidas") {
      return { data: null, error: options.materializacionError ?? null };
    }

    return { data: null, error: null };
  });

  const maybeSingle = vi.fn().mockResolvedValue({
    data: options.queryError
      ? null
      : options.data === undefined
        ? SOCIO_DETALLE
        : options.data,
    error: options.queryError ?? null,
  });
  const eqSocio = vi.fn().mockReturnValue({ maybeSingle });
  const selectSocio = vi.fn().mockReturnValue({ eq: eqSocio });

  const segundoOrder = vi.fn().mockResolvedValue({
    data: options.historialError ? null : (options.historialData ?? []),
    error: options.historialError ?? null,
  });
  const primerOrder = vi.fn().mockReturnValue({ order: segundoOrder });
  const eqHistorial = vi.fn().mockReturnValue({ order: primerOrder });
  const selectHistorial = vi.fn().mockReturnValue({ eq: eqHistorial });

  const from = vi.fn((tabla: string) => {
    if (tabla === "socios") return { select: selectSocio };
    if (tabla === "socios_membresia_eventos") return { select: selectHistorial };
    throw new Error(`Tabla inesperada: ${tabla}`);
  });

  createClientMock.mockResolvedValue({ auth: { getClaims }, rpc, from } as never);
  return {
    getClaims,
    rpc,
    from,
    selectSocio,
    eqSocio,
    maybeSingle,
    selectHistorial,
    eqHistorial,
    primerOrder,
    segundoOrder,
  };
}

describe("SocioDetallePage", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    createClientMock.mockReset();
    refreshMock.mockReset();
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it.each(["admin_general", "admin_socios"])(
    "muestra la ficha real separando solicitud y membresía para el rol %s",
    async (role) => {
      const {
        rpc,
        from,
        selectSocio,
        eqSocio,
        selectHistorial,
        eqHistorial,
        primerOrder,
        segundoOrder,
      } = mockSesion({ role });

      render(await SocioDetallePage({ params: Promise.resolve({ id: SOCIO_ID }) }));

      expect(screen.getByRole("heading", { level: 1, name: "Ana Pérez" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: "Estado de solicitud" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: "Estado de membresía" })).toBeInTheDocument();
      expect(screen.getByText("Aprobada")).toBeInTheDocument();
      expect(screen.getByText("Activa")).toBeInTheDocument();
      expect(screen.queryByText("Sin membresía")).not.toBeInTheDocument();
      expect(screen.queryByText("Sin definir")).not.toBeInTheDocument();
      expect(screen.getByText(/22\/12\/2026, 11:15/)).toBeInTheDocument();
      expect(screen.getByText("12345678")).toBeInTheDocument();
      expect(screen.getByText("01/01/1990")).toBeInTheDocument();
      expect(screen.getByText("1122334455")).toBeInTheDocument();
      expect(screen.getByText("ana@club.org")).toBeInTheDocument();
      expect(
        screen.getByText(/Los cambios de membresía quedan registrados en el historial/i),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Inactivar membresía" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Dar de baja" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Activar membresía" })).not.toBeInTheDocument();

      expect(screen.getByRole("heading", { level: 2, name: "Historial de membresía" })).toBeInTheDocument();
      expect(screen.getByText("Todavía no hay cambios de membresía registrados.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "← Volver al listado de socios" })).toHaveAttribute(
        "href",
        "/admin/socios",
      );

      expect(rpc).toHaveBeenNthCalledWith(1, "acceso_administrativo_bloqueado");
      expect(rpc).toHaveBeenNthCalledWith(2, "materializar_reservas_vencidas");
      expect(from).toHaveBeenCalledWith("socios");
      expect(from).toHaveBeenCalledWith("socios_membresia_eventos");
      expect(selectSocio).toHaveBeenCalledWith(
        "id, nombre, apellido, dni, fecha_nacimiento, telefono, email, rol, estado, membresia_estado, membresia_actualizada_en, membresia_actualizada_por, motivo_rechazo, revisado_en, confirmado_en, expira_en, created_at, updated_at",
      );
      expect(eqSocio).toHaveBeenCalledWith("id", SOCIO_ID);
      expect(selectHistorial).toHaveBeenCalledWith(
        "id, estado_anterior, estado_nuevo, actor_user_id, actor_tipo, motivo, creado_en",
      );
      expect(eqHistorial).toHaveBeenCalledWith("socio_id", SOCIO_ID);
      expect(primerOrder).toHaveBeenCalledWith("creado_en", { ascending: false });
      expect(segundoOrder).toHaveBeenCalledWith("id", { ascending: false });
    },
  );

  it("muestra el historial de membresía con fecha, cambio, responsable y motivo", async () => {
    mockSesion({
      historialData: [
        EVENTO_INACTIVACION,
        EVENTO_ACTIVACION_APROBACION,
        EVENTO_INICIALIZACION_SISTEMA,
      ],
    });

    render(await SocioDetallePage({ params: Promise.resolve({ id: SOCIO_ID }) }));

    const tabla = screen.getByRole("table", { name: "Historial de cambios de membresía" });
    expect(within(tabla).getByRole("columnheader", { name: "Fecha" })).toBeInTheDocument();
    expect(within(tabla).getByRole("columnheader", { name: "Cambio" })).toBeInTheDocument();
    expect(within(tabla).getByRole("columnheader", { name: "Responsable" })).toBeInTheDocument();
    expect(within(tabla).getByRole("columnheader", { name: "Motivo" })).toBeInTheDocument();

    expect(within(tabla).getByText("22/12/2026, 12:30")).toBeInTheDocument();
    expect(within(tabla).getByText("21/12/2026, 09:00")).toBeInTheDocument();
    expect(within(tabla).getByText("20/12/2026, 09:00")).toBeInTheDocument();

    expect(within(tabla).getByText("Activa → Inactiva")).toBeInTheDocument();
    expect(within(tabla).getAllByText("Sin membresía → Activa")).toHaveLength(2);

    expect(within(tabla).getByText("Administrador (admin-123)")).toBeInTheDocument();
    expect(within(tabla).getByText("Administrador (admin-456)")).toBeInTheDocument();
    expect(within(tabla).getByText("Sistema")).toBeInTheDocument();

    expect(
      within(tabla).getByText("Decisión de la comisión directiva"),
    ).toBeInTheDocument();
    expect(
      within(tabla).getByText("Activación automática al aprobar la solicitud"),
    ).toBeInTheDocument();
    expect(within(tabla).getByText("Sin motivo indicado")).toBeInTheDocument();
  });

  it("muestra error de historial sin ocultar la ficha del socio", async () => {
    mockSesion({ historialError: { code: "57014", message: "detalle interno" } });

    render(await SocioDetallePage({ params: Promise.resolve({ id: SOCIO_ID }) }));

    expect(screen.getByRole("heading", { level: 1, name: "Ana Pérez" })).toBeInTheDocument();
    expect(screen.getByText("Activa")).toBeInTheDocument();
    expect(
      screen.getByText(
        "No pudimos cargar el historial de membresía. Intentá nuevamente en unos minutos.",
      ),
    ).toBeInTheDocument();
    expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("detalle interno");
  });

  it("muestra el motivo cuando la solicitud fue rechazada y no ofrece acciones de membresía", async () => {
    mockSesion({
      data: {
        ...SOCIO_DETALLE,
        estado: "rechazada",
        membresia_estado: null,
        membresia_actualizada_en: null,
        membresia_actualizada_por: null,
        motivo_rechazo: "Documentación incompleta",
        revisado_en: "2026-12-21T12:00:00.000Z",
        confirmado_en: "2026-12-20T12:00:00.000Z",
      },
    });

    render(await SocioDetallePage({ params: Promise.resolve({ id: SOCIO_ID }) }));

    expect(screen.getByText("Rechazada")).toBeInTheDocument();
    expect(screen.getByText("Documentación incompleta")).toBeInTheDocument();
    expect(screen.getByText("Sin membresía")).toBeInTheDocument();
    expect(
      screen.getByText(/La membresía se asigna automáticamente cuando la solicitud es aprobada/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Activar membresía" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Inactivar membresía" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dar de baja" })).not.toBeInTheDocument();
  });

  it("muestra el vencimiento de una solicitud pendiente sin membresía", async () => {
    mockSesion({
      data: {
        ...SOCIO_DETALLE,
        estado: "pendiente",
        membresia_estado: null,
        membresia_actualizada_en: null,
        membresia_actualizada_por: null,
        revisado_en: null,
        expira_en: "2027-01-04T12:00:00.000Z",
      },
    });

    render(await SocioDetallePage({ params: Promise.resolve({ id: SOCIO_ID }) }));

    expect(screen.getByText("Pendiente")).toBeInTheDocument();
    expect(screen.getByText("04/01/2027, 09:00")).toBeInTheDocument();
    expect(screen.getByText("Sin membresía")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Activar membresía" })).not.toBeInTheDocument();
  });

  it("muestra una solicitud expirada sin membresía ni acciones de membresía", async () => {
    mockSesion({
      data: {
        ...SOCIO_DETALLE,
        estado: "expirada",
        membresia_estado: null,
        membresia_actualizada_en: null,
        membresia_actualizada_por: null,
        expira_en: "2026-12-19T12:00:00.000Z",
      },
    });

    render(await SocioDetallePage({ params: Promise.resolve({ id: SOCIO_ID }) }));

    expect(screen.getByText("Expirada")).toBeInTheDocument();
    expect(screen.getByText("Sin membresía")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Activar membresía" })).not.toBeInTheDocument();
  });

  it("muestra las acciones correspondientes según la membresía inactiva o dada de baja", async () => {
    mockSesion({
      data: { ...SOCIO_DETALLE, membresia_estado: "inactiva" },
    });
    const vistaInactiva = await SocioDetallePage({ params: Promise.resolve({ id: SOCIO_ID }) });
    const renderInactiva = render(vistaInactiva);

    expect(screen.getByText("Inactiva")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Activar membresía" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dar de baja" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Inactivar membresía" })).not.toBeInTheDocument();
    renderInactiva.unmount();

    mockSesion({
      data: { ...SOCIO_DETALLE, membresia_estado: "baja" },
    });
    render(await SocioDetallePage({ params: Promise.resolve({ id: SOCIO_ID }) }));

    expect(screen.getByText("Baja")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Activar membresía" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Inactivar membresía" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dar de baja" })).not.toBeInTheDocument();
  });

  it("responde no encontrado si el identificador no es un UUID válido sin consultar socios", async () => {
    const { rpc, from, selectHistorial } = mockSesion();

    await expect(
      SocioDetallePage({ params: Promise.resolve({ id: "no-es-un-uuid" }) }),
    ).rejects.toThrow("NOT_FOUND");

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("acceso_administrativo_bloqueado");
    expect(from).not.toHaveBeenCalled();
    expect(selectHistorial).not.toHaveBeenCalled();
  });

  it("responde no encontrado si el socio no existe sin consultar el historial", async () => {
    const { from, selectHistorial } = mockSesion({ data: null });

    await expect(
      SocioDetallePage({ params: Promise.resolve({ id: SOCIO_ID }) }),
    ).rejects.toThrow("NOT_FOUND");
    expect(from).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledWith("socios");
    expect(selectHistorial).not.toHaveBeenCalled();
  });

  it.each(["admin_contenido", "socio", "admin", "contadora", "secretaria", "desconocido"])(
    "redirige al login administrativo si el rol es %s",
    async (role) => {
      const { rpc, from } = mockSesion({ role });

      await expect(
        SocioDetallePage({ params: Promise.resolve({ id: SOCIO_ID }) }),
      ).rejects.toThrow("REDIRECT:/admin/login");
      expect(rpc).not.toHaveBeenCalled();
      expect(from).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      "una sesión de recuperación",
      { claims: { sub: "user-1", amr: [{ method: "recovery" }], app_metadata: { role: "admin_general" } } },
    ],
    ["una sesión ausente", { claimsData: { data: null, error: null } }],
    ["un acceso bloqueado", { bloqueoData: true }],
    ["un error de bloqueo", { bloqueoError: { message: "token secreto" } }],
  ])("redirige sin consultar socios con %s", async (_caso, options) => {
    const { from } = mockSesion(options);

    await expect(
      SocioDetallePage({ params: Promise.resolve({ id: SOCIO_ID }) }),
    ).rejects.toThrow("REDIRECT:/admin/login");
    expect(from).not.toHaveBeenCalled();
  });

  it("muestra error si falla la materialización sin consultar socios", async () => {
    const { from, selectHistorial } = mockSesion({
      materializacionError: { message: "error de base" },
    });

    render(await SocioDetallePage({ params: Promise.resolve({ id: SOCIO_ID }) }));

    expect(
      screen.getByText("No pudimos cargar la ficha del socio. Intentá nuevamente en unos minutos."),
    ).toBeInTheDocument();
    expect(from).not.toHaveBeenCalled();
    expect(selectHistorial).not.toHaveBeenCalled();
  });

  it("muestra error si falla la consulta o llega una fila inválida sin consultar historial", async () => {
    const conError = mockSesion({ queryError: { message: "error de base" } });
    const vistaError = await SocioDetallePage({ params: Promise.resolve({ id: SOCIO_ID }) });
    const renderError = render(vistaError);
    expect(
      screen.getByText("No pudimos cargar la ficha del socio. Intentá nuevamente en unos minutos."),
    ).toBeInTheDocument();
    expect(conError.selectHistorial).not.toHaveBeenCalled();
    renderError.unmount();

    const solicitudInvalida = mockSesion({ data: { ...SOCIO_DETALLE, estado: "activa" } });
    const vistaSolicitudInvalida = await SocioDetallePage({
      params: Promise.resolve({ id: SOCIO_ID }),
    });
    const renderSolicitudInvalida = render(vistaSolicitudInvalida);
    expect(
      screen.getByText("No pudimos cargar la ficha del socio. Intentá nuevamente en unos minutos."),
    ).toBeInTheDocument();
    expect(solicitudInvalida.selectHistorial).not.toHaveBeenCalled();
    renderSolicitudInvalida.unmount();

    const membresiaInvalida = mockSesion({
      data: { ...SOCIO_DETALLE, membresia_estado: "aprobada" },
    });
    render(await SocioDetallePage({ params: Promise.resolve({ id: SOCIO_ID }) }));
    expect(
      screen.getByText("No pudimos cargar la ficha del socio. Intentá nuevamente en unos minutos."),
    ).toBeInTheDocument();
    expect(membresiaInvalida.selectHistorial).not.toHaveBeenCalled();
  });
});
