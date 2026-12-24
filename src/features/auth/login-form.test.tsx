import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "./login-form";
import { iniciarSesion } from "./sesion-actions";

const pushMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock("./sesion-actions", () => ({
  iniciarSesion: vi.fn(),
}));

const iniciarSesionMock = vi.mocked(iniciarSesion);

async function fillCredentials(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Correo electrónico"), "socio@club.org");
  await user.type(screen.getByLabelText("Contraseña"), "ClaveSegura1");
}

describe("LoginForm", () => {
  beforeEach(() => {
    pushMock.mockClear();
    iniciarSesionMock.mockReset();
  });

  it("muestra errores de validación al enviar el formulario vacío", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    expect(screen.getByText("Ingresá tu correo electrónico.")).toBeInTheDocument();
    expect(screen.getByText("Ingresá tu contraseña.")).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toHaveAttribute("aria-invalid", "true");
    expect(iniciarSesionMock).not.toHaveBeenCalled();
  });

  it("rechaza un correo electrónico con formato inválido sin llamar al servidor", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "correo-invalido");
    await user.type(screen.getByLabelText("Contraseña"), "ClaveSegura1");
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    expect(screen.getByText("Ingresá un correo electrónico válido.")).toBeInTheDocument();
    expect(screen.queryByText("Ingresá tu contraseña.")).not.toBeInTheDocument();
    expect(iniciarSesionMock).not.toHaveBeenCalled();
  });

  it("no envía el formulario si falta la contraseña", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.type(screen.getByLabelText("Correo electrónico"), "socio@club.org");
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    expect(screen.getByText("Ingresá tu contraseña.")).toBeInTheDocument();
    expect(iniciarSesionMock).not.toHaveBeenCalled();
    expect(pushMock).not.toHaveBeenCalled();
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

  it("inicia sesión como socio y navega al destino devuelto por el servidor", async () => {
    const user = userEvent.setup();
    iniciarSesionMock.mockResolvedValue({ ok: true, redirectTo: "/inicio" });
    render(<LoginForm />);

    await fillCredentials(user);
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/inicio"));
    expect(iniciarSesionMock).toHaveBeenCalledWith(
      { email: "socio@club.org", password: "ClaveSegura1" },
      "socio",
    );
  });

  it("envía el contexto administrativo cuando se usa desde el acceso del personal", async () => {
    const user = userEvent.setup();
    iniciarSesionMock.mockResolvedValue({ ok: true, redirectTo: "/admin/solicitudes" });
    render(<LoginForm acceso="admin" />);

    await fillCredentials(user);
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/admin/solicitudes"));
    expect(iniciarSesionMock).toHaveBeenCalledWith(
      { email: "socio@club.org", password: "ClaveSegura1" },
      "admin",
    );
  });

  it("muestra la sesión iniciada sin redirección cuando el rol no tiene panel disponible", async () => {
    const user = userEvent.setup();
    iniciarSesionMock.mockResolvedValue({
      ok: true,
      redirectTo: null,
      message:
        "Sesión iniciada como administración de contenido. La sección de contenido todavía no está disponible.",
    });
    render(<LoginForm acceso="admin" />);

    await fillCredentials(user);
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    expect(await screen.findByText("Sesión iniciada")).toBeInTheDocument();
    expect(
      screen.getByText(/la sección de contenido todavía no está disponible/i),
    ).toBeInTheDocument();
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("muestra el error del servidor cuando las credenciales no son válidas", async () => {
    const user = userEvent.setup();
    iniciarSesionMock.mockResolvedValue({
      ok: false,
      message: "El correo electrónico o la contraseña no son correctos.",
    });
    render(<LoginForm />);

    await fillCredentials(user);
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    expect(
      await screen.findByText("El correo electrónico o la contraseña no son correctos."),
    ).toBeInTheDocument();
    expect(pushMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Iniciar sesión" })).toBeEnabled();
  });

  it("muestra errores de campo devueltos por el servidor", async () => {
    const user = userEvent.setup();
    iniciarSesionMock.mockResolvedValue({
      ok: false,
      message: "Revisá los datos ingresados.",
      fieldErrors: { email: "Ingresá un correo electrónico válido." },
    });
    render(<LoginForm />);

    await fillCredentials(user);
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    expect(await screen.findByText("Revisá los datos ingresados.")).toBeInTheDocument();
    expect(screen.getByText("Ingresá un correo electrónico válido.")).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toHaveAttribute("aria-invalid", "true");
  });

  it("deshabilita los controles mientras el inicio de sesión está en curso", async () => {
    const user = userEvent.setup();
    let resolveLogin: (value: Awaited<ReturnType<typeof iniciarSesion>>) => void = () => {};
    iniciarSesionMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLogin = resolve;
        }),
    );
    render(<LoginForm />);

    await fillCredentials(user);
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    expect(await screen.findByRole("button", { name: "Ingresando..." })).toBeDisabled();
    expect(screen.getByLabelText("Correo electrónico")).toBeDisabled();
    expect(screen.getByLabelText("Contraseña")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Continuar con Google" })).toBeDisabled();

    resolveLogin({ ok: true, redirectTo: "/inicio" });

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/inicio"));
  });

  it("muestra un error seguro si la acción falla de forma inesperada", async () => {
    const user = userEvent.setup();
    iniciarSesionMock.mockRejectedValue(new Error("fallo de red"));
    render(<LoginForm />);

    await fillCredentials(user);
    await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));

    expect(
      await screen.findByText("No pudimos iniciar sesión. Intentá nuevamente en unos minutos."),
    ).toBeInTheDocument();
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("muestra un aviso visual al intentar iniciar sesión con Google", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);

    await user.click(screen.getByRole("button", { name: "Continuar con Google" }));

    expect(screen.getByText("Google no disponible")).toBeInTheDocument();
    expect(
      screen.getByText(/el inicio de sesión con google todavía no está disponible/i),
    ).toBeInTheDocument();
    expect(iniciarSesionMock).not.toHaveBeenCalled();
  });

  it("oculta el acceso con Google cuando no está habilitado", () => {
    render(<LoginForm showGoogle={false} />);

    expect(screen.queryByRole("button", { name: "Continuar con Google" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Iniciar sesión" })).toBeInTheDocument();
  });
});
