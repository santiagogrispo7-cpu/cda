export type SeccionPersonal =
  "inicio" | "solicitud" | "portal" | "perfil" | "mis-cuotas" | "mis-pagos" | "beneficios";

export type EnlacePersonal = {
  id: SeccionPersonal;
  href: string;
  label: string;
};

export type SeccionPortal = {
  id: Extract<SeccionPersonal, "perfil" | "mis-cuotas" | "mis-pagos" | "beneficios">;
  href: string;
  label: string;
  descripcion: string;
  /** Se habilita cuando la página funcional de la sección esté implementada. */
  disponible: boolean;
};

const ENLACES_PERSONALES = {
  inicio: { id: "inicio", href: "/inicio", label: "Inicio" },
  solicitud: { id: "solicitud", href: "/solicitud", label: "Solicitud de membresía" },
  espacioPersonal: { id: "portal", href: "/portal", label: "Espacio personal" },
  perfil: { id: "perfil", href: "/portal/perfil", label: "Mi perfil" },
} as const satisfies Record<string, EnlacePersonal>;

/**
 * Secciones del portal privado del socio. Solo las secciones con `disponible:
 * true` tienen página implementada y se enlazan en la navegación; el resto se
 * muestra como estructura informativa sin enlaces.
 */
export const SECCIONES_PORTAL: readonly SeccionPortal[] = [
  {
    id: "perfil",
    href: "/portal/perfil",
    label: "Mi perfil",
    descripcion: "Tus datos personales y el estado de tu membresía.",
    disponible: true,
  },
  {
    id: "mis-cuotas",
    href: "/portal/mis-cuotas",
    label: "Mis cuotas",
    descripcion: "El estado de tus cuotas mensuales y los períodos pendientes.",
    disponible: false,
  },
  {
    id: "mis-pagos",
    href: "/portal/mis-pagos",
    label: "Mis pagos",
    descripcion: "El historial de pagos registrados a tu nombre.",
    disponible: false,
  },
  {
    id: "beneficios",
    href: "/portal/beneficios",
    label: "Beneficios",
    descripcion: "La información de los beneficios disponibles para socios del club.",
    disponible: false,
  },
];

export type OpcionesEnlacesPersonales = {
  permitirSolicitud?: boolean;
};

/**
 * Devuelve los enlaces de la navegación principal que corresponden al estado de
 * la cuenta. El acceso al espacio personal y a «Mi perfil» se muestra dentro del
 * menú «Mi cuenta» mediante `obtenerEnlaceEspacioPersonal` y `obtenerEnlacePerfil`.
 * La visibilidad de un enlace es solo orientativa: cada ruta mantiene su
 * autorización en el servidor.
 */
export function obtenerEnlacesPersonales({
  permitirSolicitud = false,
}: OpcionesEnlacesPersonales = {}): EnlacePersonal[] {
  const enlaces: EnlacePersonal[] = [ENLACES_PERSONALES.inicio];

  if (permitirSolicitud) {
    enlaces.push(ENLACES_PERSONALES.solicitud);
  }

  return enlaces;
}

/**
 * Devuelve el acceso al «Espacio personal» solo cuando la cuenta tiene membresía
 * activa. La ruta `/portal` conserva su autorización server-side.
 */
export function obtenerEnlaceEspacioPersonal(permitirPortal: boolean): EnlacePersonal | null {
  return permitirPortal ? ENLACES_PERSONALES.espacioPersonal : null;
}

/**
 * Devuelve el acceso a «Mi perfil» solo cuando la cuenta tiene membresía
 * activa. La ruta `/portal/perfil` conserva la misma autorización server-side
 * que el resto del portal.
 */
export function obtenerEnlacePerfil(permitirPortal: boolean): EnlacePersonal | null {
  return permitirPortal ? ENLACES_PERSONALES.perfil : null;
}
