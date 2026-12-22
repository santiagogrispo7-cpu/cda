import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ForgotPasswordForm } from "./forgot-password-form";

describe("ForgotPasswordForm", () => {
  it("valida el correo electrónico", async () => {
    const user = userEvent.setup();
    render(<ForgotPasswordForm />);

    await user.click(screen.getByRole("button", { name: "Enviar enlace de recuperación" }));

    expect(screen.getByText("Ingresá tu correo electrónico.")).toBeInTheDocument();
  });

  it("muestra la confirmación visual tras solicitar la recuperación", async () => {
    const user = userEvent.setup();
    render(<ForgotPasswordForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "socio@club.org");
    await user.click(screen.getByRole("button", { name: "Enviar enlace de recuperación" }));

    expect(screen.getByText("Revisá tu correo")).toBeInTheDocument();
    expect(screen.getByText(/si existe una cuenta con ese correo/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "establecer nueva contraseña" })).toHaveAttribute(
      "href",
      "/restablecer-contrasena",
    );
  });
});
