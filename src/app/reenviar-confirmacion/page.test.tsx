import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ResendConfirmationPage from "./page";

describe("ResendConfirmationPage", () => {
  it("muestra el formulario de reenvío para el portal de socios", async () => {
    render(await ResendConfirmationPage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Reenviar confirmación de correo" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reenviar enlace de confirmación" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Portal de socios")).toBeInTheDocument();
    expect(screen.getByText("Cuenta personal")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a iniciar sesión" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("conserva el contexto administrativo cuando acceso=admin", async () => {
    render(
      await ResendConfirmationPage({
        searchParams: Promise.resolve({ acceso: "admin" }),
      }),
    );

    expect(screen.getByText("Gestión institucional")).toBeInTheDocument();
    expect(screen.getByText("Acceso privado del personal")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a iniciar sesión" })).toHaveAttribute(
      "href",
      "/admin/login",
    );
  });
});
