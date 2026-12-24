import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import RecuperarContrasenaPage from "./page";

describe("RecuperarContrasenaPage", () => {
  it("muestra el formulario de recuperación para socios", async () => {
    render(
      await RecuperarContrasenaPage({
        searchParams: Promise.resolve({}),
      }),
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Recuperar contraseña" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a iniciar sesión" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(screen.getByText("Portal de socios")).toBeInTheDocument();
  });

  it("conserva el contexto administrativo cuando acceso=admin", async () => {
    render(
      await RecuperarContrasenaPage({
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

  it("usa el contexto de socio para valores de acceso desconocidos", async () => {
    render(
      await RecuperarContrasenaPage({
        searchParams: Promise.resolve({ acceso: "otro" }),
      }),
    );

    expect(screen.getByRole("link", { name: "Volver a iniciar sesión" })).toHaveAttribute(
      "href",
      "/login",
    );
  });
});
