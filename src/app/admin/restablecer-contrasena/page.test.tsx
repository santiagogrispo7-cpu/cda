import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MENSAJE_ENLACE_ADMIN_INVALIDO } from "@/features/auth/admin-recovery/messages";
import { consultarTokenRecuperacionAdminServidor } from "@/features/auth/admin-recovery/server";
import RestablecerContrasenaAdminPage, { metadata } from "./page";

vi.mock("@/features/auth/admin-recovery/server", () => ({
  consultarTokenRecuperacionAdminServidor: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
}));

const consultarMock = vi.mocked(consultarTokenRecuperacionAdminServidor);
const TOKEN = "A".repeat(43);
const EXPIRA = "2026-12-24T12:20:00.000Z";

describe("RestablecerContrasenaAdminPage", () => {
  beforeEach(() => {
    consultarMock.mockReset();
    consultarMock.mockResolvedValue({ valido: true, expiraEn: EXPIRA });
  });

  it("declara metadatos sin indexación ni referrer", () => {
    expect(metadata).toMatchObject({
      title: "Restablecer contraseña administrativa",
      robots: { index: false, follow: false },
      referrer: "no-referrer",
    });
  });

  it("consulta el token y muestra el formulario administrativo sin exponer el token en el DOM", async () => {
    const { container } = render(
      await RestablecerContrasenaAdminPage({
        searchParams: Promise.resolve({ token: TOKEN }),
      }),
    );

    expect(consultarMock).toHaveBeenCalledWith(TOKEN);
    expect(
      screen.getByRole("heading", { level: 1, name: "Restablecer contraseña administrativa" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Contraseña nueva")).toBeInTheDocument();
    expect(screen.getByLabelText("Confirmar contraseña nueva")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar contraseña" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a iniciar sesión" })).toHaveAttribute(
      "href",
      "/admin/login",
    );
    expect(screen.getByText("Gestión institucional")).toBeInTheDocument();
    expect(screen.getByText("Acceso privado del personal")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(TOKEN)).not.toBeInTheDocument();
    expect(container.innerHTML).not.toContain(TOKEN);
  });

  it.each([
    ["sin token", undefined],
    ["token como arreglo", [TOKEN, "otro"]],
  ])("muestra enlace inválido cuando falta un token válido (%s)", async (_caso, token) => {
    consultarMock.mockResolvedValue({ valido: false, motivo: "formato" });

    render(
      await RestablecerContrasenaAdminPage({
        searchParams: Promise.resolve(token === undefined ? {} : { token }),
      }),
    );

    expect(consultarMock).toHaveBeenCalledWith(undefined);
    expect(screen.getByText("Enlace inválido")).toBeInTheDocument();
    expect(screen.getByText(new RegExp(MENSAJE_ENLACE_ADMIN_INVALIDO.slice(0, 40)))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Solicitar un nuevo enlace" })).toHaveAttribute(
      "href",
      "/recuperar-contrasena?acceso=admin",
    );
    expect(screen.queryByLabelText("Contraseña nueva")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Guardar contraseña" }),
    ).not.toBeInTheDocument();
  });

  it("muestra enlace inválido aunque la consulta devuelva válido si el token no es un string", async () => {
    consultarMock.mockResolvedValue({ valido: true, expiraEn: EXPIRA });

    render(
      await RestablecerContrasenaAdminPage({
        searchParams: Promise.resolve({ token: [TOKEN] }),
      }),
    );

    expect(consultarMock).toHaveBeenCalledWith(undefined);
    expect(screen.getByText("Enlace inválido")).toBeInTheDocument();
    expect(screen.queryByLabelText("Contraseña nueva")).not.toBeInTheDocument();
  });

  it.each(["invalido", "expirado", "usado", "no_disponible"] as const)(
    "muestra enlace inválido y ofrece pedir otro cuando la consulta devuelve %s",
    async (motivo) => {
      consultarMock.mockResolvedValue({ valido: false, motivo });

      render(
        await RestablecerContrasenaAdminPage({
          searchParams: Promise.resolve({ token: TOKEN }),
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
      expect(screen.queryByLabelText("Contraseña nueva")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Guardar contraseña" }),
      ).not.toBeInTheDocument();
    },
  );
});
