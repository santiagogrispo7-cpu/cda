export type ContactoWhatsAppSponsor = {
  /** Número internacional argentino solo con dígitos: `549` + área + abonado. */
  numero: string;
  /** Formato legible que se muestra debajo del logo. */
  telefono: string;
  /** Identifica el contacto cuando el sponsor tiene más de un número. */
  rol?: "Principal" | "Alternativo";
};

export type LogoSponsor = {
  src: string;
  alt: string;
  width: number;
  height: number;
};

export type Sponsor = {
  id: string;
  nombre: string;
  logo: LogoSponsor;
  /** Los logos muy apaisados ocupan dos columnas para conservar su legibilidad. */
  anchoCompleto?: boolean;
  /**
   * Contactos de WhatsApp confirmados. Para habilitar un número nuevo, agregarlo
   * acá en formato internacional argentino (`549` + área + abonado, sin `+`,
   * espacios ni guiones) y el enlace se genera automáticamente.
   */
  whatsapp: readonly ContactoWhatsAppSponsor[];
};

const PATRON_WHATSAPP_ARGENTINA = /^549\d{10}$/;

/**
 * Construye el enlace oficial de WhatsApp para un número internacional argentino.
 * Devuelve `null` si el número no tiene el formato esperado, para evitar enlaces
 * incorrectos en los logos de sponsors con contacto pendiente.
 */
export function obtenerEnlaceWhatsApp(numero: string): string | null {
  const limpio = numero.trim();

  if (!/^[+\d\s().-]+$/.test(limpio)) {
    return null;
  }

  const digitos = limpio.replace(/\D/g, "");

  if (!PATRON_WHATSAPP_ARGENTINA.test(digitos)) {
    return null;
  }

  return `https://wa.me/${digitos}`;
}

/**
 * Sponsors institucionales del club. Los archivos de imagen son los originales
 * provistos por el club, copiados sin recortes ni modificaciones a `public/sponsors`.
 */
export const SPONSORS: readonly Sponsor[] = [
  {
    id: "tinta-urbana",
    nombre: "Tinta Urbana",
    logo: {
      src: "/sponsors/logo-tintaurbana.jpg",
      alt: "Logo de Tinta Urbana",
      width: 1080,
      height: 1080,
    },
    whatsapp: [{ numero: "5493329666728", telefono: "3329 666728" }],
  },
  {
    id: "transporte-carrazan",
    nombre: "Transporte Carrazan",
    logo: {
      src: "/sponsors/logo-transcarrazan.jpg",
      alt: "Logo de Transporte Carrazan",
      width: 1080,
      height: 1080,
    },
    whatsapp: [{ numero: "5493329684071", telefono: "3329 684071" }],
  },
  {
    id: "conserjeria-cda",
    nombre: "Conserjería CDA",
    logo: {
      src: "/sponsors/conserjeriacda.jpg",
      alt: "Logo de Conserjería CDA",
      width: 1080,
      height: 1080,
    },
    whatsapp: [{ numero: "5493329393253", telefono: "3329 393253" }],
  },
  {
    id: "alejandro-slica-propiedades",
    nombre: "Alejandro Slica Propiedades",
    logo: {
      src: "/sponsors/logo-alejandroslica.jpg",
      alt: "Logo de Alejandro Slica Propiedades",
      width: 1080,
      height: 1080,
    },
    whatsapp: [{ numero: "5491169959004", telefono: "+54 11 6995-9004" }],
  },
  {
    id: "transporte-desimone",
    nombre: "Transporte Desimone",
    anchoCompleto: true,
    logo: {
      src: "/sponsors/07-transporte-desimone.png",
      alt: "Logo de Transporte Desimone",
      width: 556,
      height: 134,
    },
    whatsapp: [
      { numero: "5493329607564", telefono: "3329 607564", rol: "Principal" },
      { numero: "5493329308691", telefono: "3329 308691", rol: "Alternativo" },
    ],
  },
  {
    id: "cedric-store",
    nombre: "Cedric Store",
    logo: {
      src: "/sponsors/04-cedric-store.png",
      alt: "Logo de Cedric Store",
      width: 250,
      height: 164,
    },
    whatsapp: [],
  },
  {
    id: "viajes-jj",
    nombre: "Viajes J.J.",
    logo: {
      src: "/sponsors/06-viajes-jj.png",
      alt: "Logo de Viajes J.J.",
      width: 227,
      height: 162,
    },
    whatsapp: [],
  },
];
