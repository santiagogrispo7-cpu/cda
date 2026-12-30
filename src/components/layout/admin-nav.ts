export type SeccionSocios = "cuotas" | "pagos" | "configuracion" | "solicitudes";

export type EnlaceNav = {
  id: string;
  href: string;
  label: string;
  /** Se muestra deshabilitado con la leyenda «Próximamente» y sin enlace. */
  pendiente?: boolean;
};

/** Navegación del panel de socios: siempre los mismos tres destinos. */
export const ENLACES_ADMIN_SOCIOS: readonly EnlaceNav[] = [
  { id: "cuotas", href: "/admin/socios/cuotas", label: "Cuotas y pagos" },
  { id: "configuracion", href: "/admin/socios/configuracion", label: "Configuración" },
  { id: "solicitudes", href: "/admin/solicitudes", label: "Ver solicitudes" },
];

/**
 * Devuelve el enlace activo del panel de socios.
 * `cuotas` y `pagos` comparten el enlace «Cuotas y pagos»; en la raíz y en la
 * ficha de socio (`null`) no se destaca ningún enlace.
 */
export function idActivoSocios(seccion: SeccionSocios | null): string | null {
  if (!seccion) return null;
  if (seccion === "pagos") return "cuotas";
  return seccion;
}

export const SECCIONES_CONTENIDO = [
  "noticias",
  "eventos",
  "fiestas",
  "publicidades",
  "novedades",
] as const;

export type SeccionContenido = (typeof SECCIONES_CONTENIDO)[number];

export const ETIQUETAS_SECCION_CONTENIDO: Readonly<Record<SeccionContenido, string>> =
  Object.freeze({
    noticias: "Noticias",
    eventos: "Eventos",
    fiestas: "Fiestas",
    publicidades: "Publicidades",
    novedades: "Novedades",
  });

/**
 * Navegación del panel de contenido: las cinco secciones activas y el acceso a
 * Multimedia marcado como pendiente (sin enlace ni sección implementada).
 */
export const ENLACES_ADMIN_CONTENIDO: readonly EnlaceNav[] = [
  ...SECCIONES_CONTENIDO.map((seccion) => ({
    id: seccion,
    href: `/admin/contenido?section=${seccion}`,
    label: ETIQUETAS_SECCION_CONTENIDO[seccion],
  })),
  {
    id: "multimedia",
    href: "/admin/contenido?section=multimedia",
    label: "Multimedia",
    pendiente: true,
  },
];

export function interpretarSeccionContenido(
  valor: string | string[] | undefined,
): SeccionContenido {
  const candidato = Array.isArray(valor) ? valor[0] : valor;
  return SECCIONES_CONTENIDO.find((seccion) => seccion === candidato) ?? "noticias";
}
