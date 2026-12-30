import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCuentaActual, type CuentaActual } from "@/lib/auth/socio-actual";
import PerfilPage from "./page";

vi.mock("@/lib/auth/socio-actual", () => ({
  getCuentaActual: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

const getCuentaActualMock = vi.mocked(getCuentaActual);
const NAV_ESCRITORIO = "Navegación de la cuenta personal";
const NAV_MOVIL = "Menú de la cuenta personal";

function cuentaConSocio(
  estado: "pendiente" | "aprobada" | "rechazada" | "expirada",
  membresia_estado: "activa" | "inactiva" | "baja" | null,
): CuentaActual {
  return {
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
      membresia_estado,
    },
  };
}

describe("PerfilPage", () => {
  beforeEach(() => {
    getCuentaActualMock.mockReset();
  });

  it.each(["sin_sesion", "sesion_invalida"] as const)(
    "redirige al login con estado %s",
    async (estado) => {
      getCuentaActualMock.mockResolvedValue({ estado });

      await expect(PerfilPage()).rejects.toThrow("REDIRECT:/login");
    },
  );

  it("muestra un error seguro si falla la carga de la cuenta", async () => {
    getCuentaActualMock.mockResolvedValue({ estado: "error" });

    render(await PerfilPage());

    expect(screen.getByText("No pudimos cargar tu cuenta")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: "Mi perfil" })).not.toBeInTheDocument();
  });

  it("redirige al inicio a una cuenta personal sin membresía", async () => {
    getCuentaActualMock.mockResolvedValue({
      estado: "personal",
      email: "persona@club.org",
    });

    await expect(PerfilPage()).rejects.toThrow("REDIRECT:/inicio");
  });

  it.each<[string, CuentaActual]>([
    ["solicitud pendiente", cuentaConSocio("pendiente", null)],
    ["solicitud rechazada", cuentaConSocio("rechazada", null)],
    ["solicitud expirada", cuentaConSocio("expirada", null)],
    ["membresía inactiva", cuentaConSocio("aprobada", "inactiva")],
    ["membresía dada de baja", cuentaConSocio("aprobada", "baja")],
    ["membresía sin estado", cuentaConSocio("aprobada", null)],
  ])("redirige al inicio sin mostrar el perfil con %s", async (_caso, cuenta) => {
    getCuentaActualMock.mockResolvedValue(cuenta);

    await expect(PerfilPage()).rejects.toThrow("REDIRECT:/inicio");
  });

  it("muestra solo los datos propios en modo lectura para un socio activo", async () => {
    getCuentaActualMock.mockResolvedValue(cuentaConSocio("aprobada", "activa"));

    render(await PerfilPage());

    expect(screen.getByRole("heading", { level: 1, name: "Mi perfil" })).toBeInTheDocument();
    expect(screen.getByText("Solo lectura")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Datos personales" })).toBeInTheDocument();
    expect(screen.getByText("Ana")).toBeInTheDocument();
    expect(screen.getByText("Pérez")).toBeInTheDocument();
    expect(screen.getAllByText("ana@club.org").length).toBeGreaterThan(0);
    expect(screen.getByText("Membresía activa")).toBeInTheDocument();
    expect(screen.getByText("Fecha de confirmación")).toBeInTheDocument();
    expect(screen.getByText(/01\/12\/2026/)).toBeInTheDocument();
    expect(
      screen.getByText(/la edición de datos personales todavía no está habilitada/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/muestra únicamente los datos de tu propia cuenta/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver al portal" })).toHaveAttribute(
      "href",
      "/portal",
    );

    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /guardar|editar/i })).not.toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    expect(within(nav).getByRole("link", { name: "Inicio" })).not.toHaveAttribute("aria-current");
    expect(within(nav).queryByRole("link", { name: /espacio personal/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Mi cuenta" }));
    const region = screen.getByRole("region", { name: "Opciones de la cuenta" });
    const espacioEscritorio = within(region).getByRole("link", { name: "Espacio personal" });
    expect(espacioEscritorio).toHaveAttribute("href", "/portal");
    expect(espacioEscritorio).not.toHaveAttribute("aria-current");
    expect(within(region).getByRole("link", { name: "Mi perfil" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    fireEvent.click(screen.getByRole("button", { name: "Mi cuenta" }));

    fireEvent.click(screen.getByRole("button", { name: "Abrir menú de navegación" }));
    const dialog = screen.getByRole("dialog", { name: "Menú" });
    const navMovil = within(dialog).getByRole("navigation", { name: NAV_MOVIL });
    expect(within(dialog).getByRole("link", { name: "Espacio personal" })).toHaveAttribute(
      "href",
      "/portal",
    );
    expect(within(dialog).getByRole("link", { name: "Espacio personal" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(within(navMovil).getByRole("link", { name: "Mi perfil" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});
