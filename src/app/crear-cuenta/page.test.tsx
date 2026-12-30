import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CreateAccountPage from "./page";

describe("CreateAccountPage", () => {
  it("muestra la creación de cuenta personal con la identidad del club", () => {
    render(<CreateAccountPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Crear cuenta" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/club deportivo alsina/i).length).toBeGreaterThan(0);
    expect(
      screen.getByRole("img", { name: "Escudo del Club Deportivo Alsina" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/cuenta personal para ingresar al sitio del club/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toBeInTheDocument();
    expect(screen.queryByLabelText("DNI")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Iniciar sesión" })).toHaveAttribute(
      "href",
      "/login",
    );
  });
});
