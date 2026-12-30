import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SeccionSponsors } from "./seccion-sponsors";

describe("SeccionSponsors", () => {
  it("muestra la sección institucional con los siete logos sin recortes", () => {
    const { container } = render(<SeccionSponsors />);

    expect(
      screen.getByRole("heading", { level: 2, name: "Nuestros sponsors" }),
    ).toBeInTheDocument();

    const imagenes = Array.from(container.querySelectorAll("img"));
    expect(imagenes).toHaveLength(7);
    expect(imagenes.every((imagen) => imagen.className.includes("object-contain"))).toBe(true);
    expect(imagenes.some((imagen) => imagen.className.includes("object-cover"))).toBe(false);

    for (const nombre of [
      "Tinta Urbana",
      "Transporte Carrazan",
      "Conserjería CDA",
      "Alejandro Slica Propiedades",
      "Transporte Desimone",
      "Cedric Store",
      "Viajes J.J.",
    ]) {
      expect(screen.getByRole("heading", { level: 3, name: nombre })).toBeInTheDocument();
      expect(screen.getByAltText(`Logo de ${nombre}`)).toBeInTheDocument();
    }

    const lista = container.querySelector("ul");
    expect(lista).toHaveClass("grid", "grid-cols-2", "lg:grid-cols-4");
    expect(
      screen.getByRole("heading", { level: 3, name: "Transporte Desimone" }).closest("li"),
    ).toHaveClass("col-span-2");
  });

  it("habilita WhatsApp en los logos con teléfono confirmado y conserva ambos contactos de Desimone", () => {
    render(<SeccionSponsors />);

    const tinta = screen.getByRole("link", {
      name: "Escribir a Tinta Urbana por WhatsApp al 3329 666728",
    });
    expect(tinta).toHaveAttribute("href", "https://wa.me/5493329666728");
    expect(tinta).toHaveAttribute("target", "_blank");
    expect(tinta).toHaveAttribute("rel", "noopener noreferrer");
    expect(within(tinta).getByAltText("Logo de Tinta Urbana")).toBeInTheDocument();

    expect(
      screen.getByRole("link", {
        name: "Escribir a Transporte Carrazan por WhatsApp al 3329 684071",
      }),
    ).toHaveAttribute("href", "https://wa.me/5493329684071");

    expect(
      screen.getByRole("link", {
        name: "Escribir a Conserjería CDA por WhatsApp al 3329 393253",
      }),
    ).toHaveAttribute("href", "https://wa.me/5493329393253");

    expect(
      screen.getByRole("link", {
        name: "Escribir a Alejandro Slica Propiedades por WhatsApp al +54 11 6995-9004",
      }),
    ).toHaveAttribute("href", "https://wa.me/5491169959004");

    const logoDesimone = screen.getByRole("link", {
      name: "Abrir WhatsApp de Transporte Desimone",
    });
    expect(logoDesimone).toHaveAttribute("href", "https://wa.me/5493329607564");

    const principal = screen.getByRole("link", {
      name: "Escribir a Transporte Desimone por WhatsApp al contacto principal 3329 607564",
    });
    const alternativo = screen.getByRole("link", {
      name: "Escribir a Transporte Desimone por WhatsApp al contacto alternativo 3329 308691",
    });
    expect(principal).toHaveAttribute("href", "https://wa.me/5493329607564");
    expect(alternativo).toHaveAttribute("href", "https://wa.me/5493329308691");
    expect(screen.getByText("Principal")).toBeInTheDocument();
    expect(screen.getByText("Alternativo")).toBeInTheDocument();
    expect(screen.getByText("3329 607564")).toBeInTheDocument();
    expect(screen.getByText("3329 308691")).toBeInTheDocument();

    for (const enlace of screen.getAllByRole("link")) {
      expect(enlace).toHaveAttribute("target", "_blank");
      expect(enlace).toHaveAttribute("rel", "noopener noreferrer");
      expect(enlace.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/549\d{10}$/);
    }
  });

  it("muestra Cedric Store y Viajes J.J. como logos sin enlaces de WhatsApp", () => {
    render(<SeccionSponsors />);

    for (const nombre of ["Cedric Store", "Viajes J.J."]) {
      const logo = screen.getByAltText(`Logo de ${nombre}`);
      expect(logo.closest("a")).toBeNull();
    }

    expect(screen.queryByRole("link", { name: /cedric store/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /viajes j\.j\./i })).not.toBeInTheDocument();
  });
});
