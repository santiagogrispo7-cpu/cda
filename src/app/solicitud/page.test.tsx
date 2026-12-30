import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCuentaActual, type CuentaActual } from "@/lib/auth/socio-actual";
import SolicitudPage from "./page";

vi.mock("@/lib/auth/socio-actual", () => ({
  getCuentaActual: vi.fn(),
}));

vi.mock("@/features/socios/solicitud-membresia-actions", () => ({
  solicitarMembresia: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

const getCuentaActualMock = vi.mocked(getCuentaActual);
const NAV_ESCRITORIO = "Navegación de la cuenta personal";

describe("SolicitudPage", () => {
  beforeEach(() => {
    getCuentaActualMock.mockReset();
  });

  it.each(["sin_sesion", "sesion_invalida"] as const)(
    "redirige al login con estado %s",
    async (estado) => {
      getCuentaActualMock.mockResolvedValue({ estado });

      await expect(SolicitudPage()).rejects.toThrow("REDIRECT:/login");
    },
  );

  it("muestra un error seguro si falla la carga de la cuenta", async () => {
    getCuentaActualMock.mockResolvedValue({ estado: "error" });

    render(await SolicitudPage());

    expect(screen.getByText("No pudimos cargar tu cuenta")).toBeInTheDocument();
    expect(screen.queryByLabelText("DNI")).not.toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    expect(within(nav).getByRole("link", { name: "Inicio" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).queryByRole("link", { name: /solicitud|portal/i })).not.toBeInTheDocument();
  });

  it("muestra el formulario de solicitud para una cuenta personal", async () => {
    getCuentaActualMock.mockResolvedValue({
      estado: "personal",
      email: "persona@club.org",
    });

    render(await SolicitudPage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Solicitar membresía" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/la solicitud se va a asociar a tu cuenta/i)).toBeInTheDocument();
    expect(screen.getByText(/persona@club\.org/)).toBeInTheDocument();
    expect(screen.getByLabelText("DNI")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar solicitud" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "Cómo sigue tu solicitud" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Enviás tus datos")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a mi cuenta" })).toHaveAttribute(
      "href",
      "/inicio",
    );

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    const solicitudNav = within(nav).getByRole("link", { name: "Solicitud de membresía" });
    expect(solicitudNav).toHaveAttribute("href", "/solicitud");
    expect(solicitudNav).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Inicio" })).not.toHaveAttribute("aria-current");
    expect(within(nav).queryByRole("link", { name: /portal/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
    const dialog = screen.getByRole("dialog", { name: "Menú" });
    expect(within(dialog).getByRole("button", { name: "Cerrar sesión" })).toBeInTheDocument();
  });

  it.each(["pendiente", "aprobada", "rechazada", "expirada"] as const)(
    "redirige al inicio cuando la cuenta ya tiene una solicitud %s",
    async (estado) => {
      const cuenta: CuentaActual = {
        estado: "con_socio",
        email: "ana@club.org",
        socio: {
          id: "socio-1",
          user_id: "user-1",
          nombre: "Ana",
          apellido: "Pérez",
          email: "ana@club.org",
          rol: "socio",
          estado,
          motivo_rechazo: null,
          confirmado_en: "2026-12-01T10:00:00.000Z",
          expira_en: null,
          membresia_estado: estado === "aprobada" ? "activa" : null,
        },
      };
      getCuentaActualMock.mockResolvedValue(cuenta);

      await expect(SolicitudPage()).rejects.toThrow("REDIRECT:/inicio");
    },
  );
});
