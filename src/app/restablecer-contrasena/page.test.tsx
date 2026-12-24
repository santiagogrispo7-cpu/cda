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

function mockClaims(
  response: { data: { claims: unknown } | null; error: unknown } = {
    data: { claims: RECOVERY_CLAIMS },
    error: null,
  },
) {
  const getClaims = vi.fn().mockResolvedValue(response);
  createClientMock.mockResolvedValue({ auth: { getClaims } } as never);
  return { getClaims };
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
