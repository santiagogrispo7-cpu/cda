import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AdminLoginPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

describe("AdminLoginPage", () => {
  it("muestra el acceso administrativo para el personal del club", () => {
    render(<AdminLoginPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Acceso administrativo" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toBeInTheDocument();
    expect(screen.getByLabelText("Contraseña")).toBeInTheDocument();
    expect(screen.getByText(/administración, contaduría o secretaría/i)).toBeInTheDocument();
  });

  it("enlaza la recuperación al contexto administrativo y no ofrece crear cuenta", () => {
    render(<AdminLoginPage />);

    expect(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toHaveAttribute(
      "href",
      "/recuperar-contrasena?acceso=admin",
    );
    expect(screen.getByRole("link", { name: "Ir al portal de socios" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(screen.queryByRole("link", { name: "Crear cuenta" })).not.toBeInTheDocument();
  });

  it("no ofrece inicio de sesión con Google", () => {
    render(<AdminLoginPage />);

    expect(screen.queryByRole("button", { name: "Continuar con Google" })).not.toBeInTheDocument();
  });
});
