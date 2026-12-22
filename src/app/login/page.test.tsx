import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LoginPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

describe("LoginPage", () => {
  it("muestra la identidad del club, el escudo y el formulario de inicio de sesión", () => {
    render(<LoginPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Iniciar sesión" })).toBeInTheDocument();
    expect(screen.getAllByText(/club deportivo alsina/i).length).toBeGreaterThan(0);
    expect(
      screen.getByRole("img", { name: "Escudo del Club Deportivo Alsina" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toBeInTheDocument();
    expect(screen.getByLabelText("Contraseña")).toBeInTheDocument();
  });

  it("ofrece recuperación de contraseña, Google y acceso administrativo", () => {
    render(<LoginPage />);

    expect(screen.getByRole("link", { name: "¿Olvidaste tu contraseña?" })).toHaveAttribute(
      "href",
      "/recuperar-contrasena",
    );
    expect(screen.getByRole("button", { name: "Continuar con Google" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Acceso administrativo" })).toHaveAttribute(
      "href",
      "/admin/login",
    );
  });

  it("enlaza al registro de socios en dos pasos", () => {
    render(<LoginPage />);

    expect(screen.getByRole("link", { name: "Crear cuenta" })).toHaveAttribute(
      "href",
      "/crear-cuenta",
    );
    expect(screen.queryByText(/invitaci/i)).not.toBeInTheDocument();
  });
});
