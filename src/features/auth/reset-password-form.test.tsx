import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ResetPasswordForm } from "./reset-password-form";

describe("ResetPasswordForm", () => {
  it("valida que ambas contraseñas coincidan", async () => {
    const user = userEvent.setup();
    render(<ResetPasswordForm />);

    await user.type(screen.getByLabelText("Contraseña nueva"), "nueva-clave");
    await user.type(screen.getByLabelText("Confirmar contraseña nueva"), "otra-clave");
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    expect(screen.getByText("Las contraseñas no coinciden.")).toBeInTheDocument();
  });

  it("muestra la confirmación al guardar una contraseña nueva", async () => {
    const user = userEvent.setup();
    render(<ResetPasswordForm />);

    await user.type(screen.getByLabelText("Contraseña nueva"), "nueva-clave");
    await user.type(screen.getByLabelText("Confirmar contraseña nueva"), "nueva-clave");
    await user.click(screen.getByRole("button", { name: "Guardar contraseña" }));

    expect(screen.getByText("Contraseña actualizada")).toBeInTheDocument();
    expect(
      screen.getByText(/ya podés iniciar sesión con tu nueva contraseña/i),
    ).toBeInTheDocument();
  });
});
