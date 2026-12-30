import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import RestablecerContrasenaPage from "./page";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
}));

const createClientMock = vi.mocked(createClient);

const RECOVERY_CLAIMS = {
  sub: "user-1",
  amr: [{ method: "recovery" }],
  app_metadata: {},
};

const NORMAL_CLAIMS = {
  sub: "user-1",
  amr: [{ method: "password" }],
  app_metadata: {},
};

const OTP_RECOVERY_CLAIMS = {
  sub: "user-1",
  session_id: "11111111-1111-4111-8111-111111111111",
  amr: [{ method: "otp" }],
  app_metadata: {},
};

function mockClaims(
  response: { data: { claims: unknown } | null; error: unknown } = {
    data: { claims: RECOVERY_CLAIMS },
    error: null,
  },
  autorizacion: { data: unknown; error: unknown } = { data: false, error: null },
  registro: { data: unknown; error: unknown } = { data: false, error: null },
) {
  const getClaims = vi.fn().mockResolvedValue(response);
  const rpc = vi.fn().mockImplementation(async (nombre: string) => {
    if (nombre === "sesion_recuperacion_autorizada") {
      return autorizacion;
    }
    if (nombre === "sesion_recuperacion_registrada") {
      return registro;
    }
    return { data: null, error: null };
  });
  createClientMock.mockResolvedValue({ auth: { getClaims }, rpc } as never);
  return { getClaims, rpc };
}

describe("RestablecerContrasenaPage", () => {
  beforeEach(() => {
    createClientMock.mockReset();
  });

  it("muestra el formulario para establecer una contraseña nueva con sesión de recuperación", async () => {
    mockClaims();

    render(
      await RestablecerContrasenaPage({
        searchParams: Promise.resolve({}),
      }),
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Establecer nueva contraseña" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Contraseña nueva")).toBeInTheDocument();
    expect(screen.getByLabelText("Confirmar contraseña nueva")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a iniciar sesión" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("muestra el formulario para una sesión OTP autorizada como recuperación", async () => {
    const { rpc } = mockClaims(
      { data: { claims: OTP_RECOVERY_CLAIMS }, error: null },
      { data: true, error: null },
    );

    render(
      await RestablecerContrasenaPage({
        searchParams: Promise.resolve({}),
      }),
    );

    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_autorizada");
    expect(rpc).not.toHaveBeenCalledWith("sesion_recuperacion_registrada");
    expect(screen.getByLabelText("Contraseña nueva")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("deniega el formulario para una sesión OTP sin autorización ni registro de recuperación", async () => {
    const { rpc } = mockClaims(
      { data: { claims: OTP_RECOVERY_CLAIMS }, error: null },
      { data: false, error: null },
    );

    render(
      await RestablecerContrasenaPage({
        searchParams: Promise.resolve({}),
      }),
    );

    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_autorizada");
    expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_registrada");
    expect(screen.getByText("Enlace inválido")).toBeInTheDocument();
    expect(screen.queryByLabelText("Contraseña nueva")).not.toBeInTheDocument();
  });

  it("deniega el formulario para una sesión OTP registrada cuya autorización venció o fue revocada", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { rpc } = mockClaims(
      { data: { claims: OTP_RECOVERY_CLAIMS }, error: null },
      { data: false, error: null },
      { data: true, error: null },
    );

    try {
      render(
        await RestablecerContrasenaPage({
          searchParams: Promise.resolve({}),
        }),
      );

      expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_autorizada");
      expect(rpc).toHaveBeenCalledWith("sesion_recuperacion_registrada");
      expect(screen.getByText("Enlace inválido")).toBeInTheDocument();
      expect(screen.queryByLabelText("Contraseña nueva")).not.toBeInTheDocument();
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("deniega el formulario si falla la verificación del registro OTP", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockClaims(
      { data: { claims: OTP_RECOVERY_CLAIMS }, error: null },
      { data: false, error: null },
      { data: null, error: { status: 500, code: "unexpected", message: "token secreto" } },
    );

    try {
      render(
        await RestablecerContrasenaPage({
          searchParams: Promise.resolve({}),
        }),
      );

      expect(screen.getByText("Enlace inválido")).toBeInTheDocument();
      expect(screen.queryByLabelText("Contraseña nueva")).not.toBeInTheDocument();
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("deniega el formulario si falla la verificación de autorización OTP", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockClaims(
      { data: { claims: OTP_RECOVERY_CLAIMS }, error: null },
      { data: null, error: { status: 500, code: "unexpected", message: "token secreto" } },
    );

    try {
      render(
        await RestablecerContrasenaPage({
          searchParams: Promise.resolve({}),
        }),
      );

      expect(screen.getByText("Enlace inválido")).toBeInTheDocument();
      expect(screen.queryByLabelText("Contraseña nueva")).not.toBeInTheDocument();
      expect(JSON.stringify(consoleErrorSpy.mock.calls)).not.toContain("token secreto");
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("bloquea el formulario nativo de una cuenta administrativa con sesión OTP autorizada", async () => {
    mockClaims(
      {
        data: {
          claims: {
            ...OTP_RECOVERY_CLAIMS,
            app_metadata: { role: "admin_socios" },
          },
        },
        error: null,
      },
      { data: true, error: null },
    );

    render(
      await RestablecerContrasenaPage({
        searchParams: Promise.resolve({ acceso: "admin" }),
      }),
    );

    expect(screen.getByText("Enlace inválido")).toBeInTheDocument();
    expect(screen.queryByLabelText("Contraseña nueva")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a iniciar sesión" })).toHaveAttribute(
      "href",
      "/admin/login",
    );
  });

  it("conserva el contexto administrativo cuando acceso=admin", async () => {
    mockClaims();

    render(
      await RestablecerContrasenaPage({
        searchParams: Promise.resolve({ acceso: "admin" }),
      }),
    );

    expect(screen.getByRole("link", { name: "Volver a iniciar sesión" })).toHaveAttribute(
      "href",
      "/admin/login",
    );
    expect(screen.getByText("Gestión institucional")).toBeInTheDocument();
    expect(screen.getByText("Acceso privado del personal")).toBeInTheDocument();
  });

  it("muestra el error de enlace inválido cuando el callback de recuperación falla", async () => {
    mockClaims();

    render(
      await RestablecerContrasenaPage({
        searchParams: Promise.resolve({ error: "recuperacion" }),
      }),
    );

    expect(screen.getByText("Enlace inválido")).toBeInTheDocument();
    expect(
      screen.getByText(
        "El enlace para restablecer la contraseña venció o no es válido. Pedí uno nuevo.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar contraseña" })).toBeInTheDocument();
  });

  it("muestra el error de recuperación sin perder el contexto administrativo", async () => {
    mockClaims();

    render(
      await RestablecerContrasenaPage({
        searchParams: Promise.resolve({ acceso: "admin", error: "recuperacion" }),
      }),
    );

    expect(screen.getByText("Enlace inválido")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a iniciar sesión" })).toHaveAttribute(
      "href",
      "/admin/login",
    );
  });

  it("no muestra el aviso de enlace inválido para otros errores", async () => {
    mockClaims();

    render(
      await RestablecerContrasenaPage({
        searchParams: Promise.resolve({ error: "otro" }),
      }),
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["una sesión normal", { data: { claims: NORMAL_CLAIMS }, error: null }],
    [
      "una AMR inválida",
      {
        data: {
          claims: { sub: "user-1", amr: [], app_metadata: {} },
        },
        error: null,
      },
    ],
    ["una sesión ausente", { data: null, error: null }],
    [
      "claims sin usuario",
      { data: { claims: { amr: [{ method: "recovery" }] } }, error: null },
    ],
  ])(
    "deniega el formulario y ofrece pedir otro enlace con %s",
    async (_caso, response) => {
      mockClaims(response);

      render(
        await RestablecerContrasenaPage({
          searchParams: Promise.resolve({}),
        }),
      );

      expect(screen.getByText("Enlace inválido")).toBeInTheDocument();
      expect(
        screen.getByText(/el enlace para restablecer la contraseña venció o no es válido/i),
      ).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Solicitar un nuevo enlace" })).toHaveAttribute(
        "href",
        "/recuperar-contrasena",
      );
      expect(screen.queryByLabelText("Contraseña nueva")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Guardar contraseña" }),
      ).not.toBeInTheDocument();
    },
  );

  it("conserva el contexto administrativo al denegar el formulario", async () => {
    mockClaims({ data: { claims: NORMAL_CLAIMS }, error: null });

    render(
      await RestablecerContrasenaPage({
        searchParams: Promise.resolve({ acceso: "admin" }),
      }),
    );

    expect(screen.getByText("Enlace inválido")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Solicitar un nuevo enlace" })).toHaveAttribute(
      "href",
      "/recuperar-contrasena?acceso=admin",
    );
    expect(screen.getByRole("link", { name: "Volver a iniciar sesión" })).toHaveAttribute(
      "href",
      "/admin/login",
    );
    expect(screen.queryByRole("button", { name: "Guardar contraseña" })).not.toBeInTheDocument();
  });
});
