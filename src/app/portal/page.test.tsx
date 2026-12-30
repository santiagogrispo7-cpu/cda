import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCuentaActual, type CuentaActual } from "@/lib/auth/socio-actual";
import PortalPage from "./page";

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

describe("PortalPage", () => {
  beforeEach(() => {
    getCuentaActualMock.mockReset();
  });

  it.each(["sin_sesion", "sesion_invalida"] as const)(
    "redirige al login con estado %s",
    async (estado) => {
      getCuentaActualMock.mockResolvedValue({ estado });

      await expect(PortalPage()).rejects.toThrow("REDIRECT:/login");
    },
  );

  it("muestra un error seguro si falla la carga de la cuenta", async () => {
    getCuentaActualMock.mockResolvedValue({ estado: "error" });

    render(await PortalPage());

    expect(screen.getByText("No pudimos cargar tu cuenta")).toBeInTheDocument();
    expect(screen.queryByText(/hola, ana/i)).not.toBeInTheDocument();
  });

  it("redirige al inicio a una cuenta personal sin membresía", async () => {
    getCuentaActualMock.mockResolvedValue({
      estado: "personal",
      email: "persona@club.org",
    });

    await expect(PortalPage()).rejects.toThrow("REDIRECT:/inicio");
  });

  it.each<[string, CuentaActual]>([
    ["solicitud pendiente", cuentaConSocio("pendiente", null)],
    ["solicitud rechazada", cuentaConSocio("rechazada", null)],
    ["solicitud expirada", cuentaConSocio("expirada", null)],
    ["membresía inactiva", cuentaConSocio("aprobada", "inactiva")],
    ["membresía dada de baja", cuentaConSocio("aprobada", "baja")],
    ["membresía sin estado", cuentaConSocio("aprobada", null)],
  ])("redirige al inicio sin mostrar el portal con %s", async (_caso, cuenta) => {
    getCuentaActualMock.mockResolvedValue(cuenta);

    await expect(PortalPage()).rejects.toThrow("REDIRECT:/inicio");
  });

  it("muestra el portal a un socio aprobado con membresía activa y habilita Mi perfil", async () => {
    getCuentaActualMock.mockResolvedValue(cuentaConSocio("aprobada", "activa"));

    render(await PortalPage());

    expect(screen.getByRole("heading", { level: 1, name: "Portal de socios" })).toBeInTheDocument();
    expect(screen.getByText("Membresía activa")).toBeInTheDocument();
    expect(screen.getAllByText(/club deportivo alsina/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/hola, ana/i)).toBeInTheDocument();
    expect(screen.getByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Volver a mi cuenta" })).toHaveAttribute(
      "href",
      "/inicio",
    );
    expect(screen.getByRole("link", { name: "Ver mi perfil" })).toHaveAttribute(
      "href",
      "/portal/perfil",
    );

    const nav = screen.getByRole("navigation", { name: NAV_ESCRITORIO });
    expect(within(nav).getByRole("link", { name: "Inicio" })).not.toHaveAttribute("aria-current");
    expect(within(nav).queryByRole("link", { name: /espacio personal/i })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: /solicitud/i })).not.toBeInTheDocument();

    expect(
      screen.getByRole("heading", { level: 2, name: "Secciones del portal" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Mi perfil" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Mis cuotas" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Mis pagos" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Beneficios" })).toBeInTheDocument();
    expect(screen.getAllByText("Próximamente")).toHaveLength(3);
    expect(screen.getByText("Disponible")).toBeInTheDocument();

    const abrirPerfil = screen.getByRole("link", { name: "Abrir" });
    expect(abrirPerfil).toHaveAttribute("href", "/portal/perfil");
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(4);

    for (const href of ["/portal/mis-cuotas", "/portal/mis-pagos", "/portal/beneficios"]) {
      expect(document.querySelector(`a[href="${href}"]`)).toBeNull();
    }

    fireEvent.click(screen.getByRole("button", { name: "Mi cuenta" }));
    const region = screen.getByRole("region", { name: "Opciones de la cuenta" });
    const espacioPersonal = within(region).getByRole("link", { name: "Espacio personal" });
    expect(espacioPersonal).toHaveAttribute("href", "/portal");
    expect(espacioPersonal).toHaveAttribute("aria-current", "page");
    const perfil = within(region).getByRole("link", { name: "Mi perfil" });
    expect(perfil).toHaveAttribute("href", "/portal/perfil");
    expect(perfil).not.toHaveAttribute("aria-current");
  });
});
