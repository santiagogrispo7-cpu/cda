import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "./login-form";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

describe("LoginForm", () => {
  beforeEach(() => {
    pushMock.mockClear();
  });

  it("muestra errores de validación al enviar el formulario vacío", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    expect(screen.getByText("Ingresá tu correo electrónico.")).toBeInTheDocument();
    expect(screen.getByText("Ingresá tu contraseña.")).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toHaveAttribute("aria-invalid", "true");
  });

  it("rechaza un correo electrónico con formato inválido", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "correo-invalido");
    await user.type(screen.getByLabelText("Contraseña"), "secreta");
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    expect(screen.getByText("Ingresá un correo electrónico válido.")).toBeInTheDocument();
    expect(screen.queryByText("Ingresá tu contraseña.")).not.toBeInTheDocument();
  });

  it("permite mostrar y ocultar la contraseña", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    const passwordInput = screen.getByLabelText("Contraseña");
    expect(passwordInput).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("button", { name: "Mostrar contraseña" }));
    expect(passwordInput).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Ocultar contraseña" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(screen.getByRole("button", { name: "Ocultar contraseña" }));
    expect(passwordInput).toHaveAttribute("type", "password");
  });

  it("navega al destino indicado cuando las credenciales tienen formato válido", async () => {
    const user = userEvent.setup();
    render(<LoginForm redirectTo="/inicio" />);

    await user.type(screen.getByLabelText("Correo electrónico"), "socio@club.org");
    await user.type(screen.getByLabelText("Contraseña"), "secreta");
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    expect(pushMock).toHaveBeenCalledWith("/inicio");
    expect(screen.queryByText("Ingresá tu correo electrónico.")).not.toBeInTheDocument();
    expect(screen.queryByText("Ingresá tu contraseña.")).not.toBeInTheDocument();
  });

  it("no navega cuando la validación falla", async () => {
    const user = userEvent.setup();
    render(<LoginForm redirectTo="/inicio" />);

    await user.type(screen.getByLabelText("Correo electrónico"), "socio@club.org");
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    expect(pushMock).not.toHaveBeenCalled();
    expect(screen.getByText("Ingresá tu contraseña.")).toBeInTheDocument();
  });

  it("avisa que la autenticación aún no está conectada cuando no hay destino", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "socio@club.org");
    await user.type(screen.getByLabelText("Contraseña"), "secreta");
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    expect(screen.getByText(/la autenticación todavía no está disponible/i)).toBeInTheDocument();
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("muestra un aviso visual al intentar iniciar sesión con Google", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.click(screen.getByRole("button", { name: "Continuar con Google" }));

    expect(
      screen.getByText(/el inicio de sesión con google todavía no está disponible/i),
    ).toBeInTheDocument();
  });

  it("oculta el acceso con Google cuando no está habilitado", () => {
    render(<LoginForm showGoogle={false} />);

    expect(screen.queryByRole("button", { name: "Continuar con Google" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Iniciar sesión" })).toBeInTheDocument();
  });
});
