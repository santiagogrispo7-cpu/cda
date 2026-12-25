import { render, screen } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import { mockPaginaAdmin } from "@/test/pagina-admin-fake";
import ContenidoPage from "./page";

// Mock de Supabase server
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

describe("ContenidoPage", () => {
  beforeEach(() => {
    // Mock de sesión con rol admin_contenido
    mockPaginaAdmin({ role: "admin_contenido" });
  });

  it("debe renderizar el panel de contenido para admin_contenido", async () => {
    await render(<ContenidoPage />);
    // El panel debe cargarse sin redirigir (usuario con rol correcto)
    expect(screen.getByRole("heading", { name: "Panel de Contenido" })).toBeInTheDocument();
  });

  it("debe denegar acceso a admin_socios", async () => {
    // Mock de sesión con rol admin_socios
    mockPaginaAdmin({ role: "admin_socios" });
    await render(<ContenidoPage />);
    // Debe redirigir al login para admin_socios
    const loginLink = screen.getByRole("link", { name: "Cerrar sesión" });
    expect(loginLink).toBeInTheDocument();
  });

  it("debe denegar acceso a socio", async () => {
    // Mock de sesión con rol socio
    mockPaginaAdmin({ role: "socio" });
    await render(<ContenidoPage />);
    // Debe redirigir (no debe mostrar el panel)
    const heading = screen.getByRole("heading", { name: "Panel de Contenido" });
    expect(heading).not.toBeInTheDocument();
  });

  it("debe denegar acceso a acceso anónimo", async () => {
    // Mock sin rol definido
    mockPaginaAdmin({ role: null });
    await render(<ContenidoPage />);
    // Debe redirigir
    const loginLink = screen.getByRole("link", { name: "Cerrar sesión" });
    expect(loginLink).toBeInTheDocument();
  });

  it("debe permitir acceso a admin_general", async () => {
    // Mock de sesión con rol admin_general
    mockPaginaAdmin({ role: "admin_general" });
    await render(<ContenidoPage />);
    // El panel debe cargarse (admin_general tiene acceso completo)
    expect(screen.getByRole("heading", { name: "Panel de Contenido" })).toBeInTheDocument();
  });
});