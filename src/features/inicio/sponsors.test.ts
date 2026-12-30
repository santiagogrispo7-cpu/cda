import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { obtenerEnlaceWhatsApp, SPONSORS } from "./sponsors";

describe("SPONSORS", () => {
  it("define los siete sponsors con sus logos originales en public/sponsors", () => {
    expect(SPONSORS.map((sponsor) => sponsor.nombre)).toEqual([
      "Tinta Urbana",
      "Transporte Carrazan",
      "Conserjería CDA",
      "Alejandro Slica Propiedades",
      "Transporte Desimone",
      "Cedric Store",
      "Viajes J.J.",
    ]);

    for (const sponsor of SPONSORS) {
      expect(sponsor.logo.src).toMatch(/^\/sponsors\/[\w.-]+$/);
      expect(sponsor.logo.alt).toContain(sponsor.nombre);
      expect(
        existsSync(resolve(process.cwd(), "public", sponsor.logo.src.replace(/^\//, ""))),
      ).toBe(true);
    }
  });

  it("genera los enlaces oficiales de WhatsApp con formato internacional argentino", () => {
    const enlaces = Object.fromEntries(
      SPONSORS.map((sponsor) => [
        sponsor.nombre,
        sponsor.whatsapp.map((contacto) => obtenerEnlaceWhatsApp(contacto.numero)),
      ]),
    );

    expect(enlaces).toEqual({
      "Tinta Urbana": ["https://wa.me/5493329666728"],
      "Transporte Carrazan": ["https://wa.me/5493329684071"],
      "Conserjería CDA": ["https://wa.me/5493329393253"],
      "Alejandro Slica Propiedades": ["https://wa.me/5491169959004"],
      "Transporte Desimone": ["https://wa.me/5493329607564", "https://wa.me/5493329308691"],
      "Cedric Store": [],
      "Viajes J.J.": [],
    });
  });

  it("conserva los dos contactos de Transporte Desimone como principal y alternativo", () => {
    const desimone = SPONSORS.find((sponsor) => sponsor.id === "transporte-desimone");

    expect(desimone?.whatsapp).toEqual([
      { numero: "5493329607564", telefono: "3329 607564", rol: "Principal" },
      { numero: "5493329308691", telefono: "3329 308691", rol: "Alternativo" },
    ]);
  });

  it("no inventa contactos para Cedric Store ni Viajes J.J.", () => {
    for (const id of ["cedric-store", "viajes-jj"]) {
      const sponsor = SPONSORS.find((item) => item.id === id);
      expect(sponsor?.whatsapp).toEqual([]);
    }
  });
});

describe("obtenerEnlaceWhatsApp", () => {
  it("normaliza un número internacional con espacios, guiones o signo más", () => {
    expect(obtenerEnlaceWhatsApp("+54 9 3329 666-728")).toBe("https://wa.me/5493329666728");
  });

  it.each(["", "3329666728", "+54 11 6995-9004", "54933296667", "5493329666728x"])(
    "devuelve null para el número inválido %s",
    (numero) => {
      expect(obtenerEnlaceWhatsApp(numero)).toBeNull();
    },
  );
});
