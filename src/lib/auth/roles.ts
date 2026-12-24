import { z } from "zod";

/**
 * Roles del personal. Se obtienen exclusivamente de `user.app_metadata.role`
 * de Supabase Auth; nunca de `public.socios.rol` ni de `user_metadata`.
 */
export const ROLES_PERSONAL = ["admin_general", "admin_socios", "admin_contenido"] as const;

export const rolPersonalSchema = z.enum(ROLES_PERSONAL);

export type RolPersonal = z.infer<typeof rolPersonalSchema>;

/**
 * Condición de socio. No es un rol de personal ni se guarda en
 * `app_metadata.role`: se deriva de la existencia de una fila en
 * `public.socios` asociada al `user_id`. Una misma persona puede tener
 * simultáneamente un rol de personal y una cuenta de socio.
 */
export const ROL_SOCIO = "socio" as const;

export type RolSocio = typeof ROL_SOCIO;

export const ROLES = [...ROLES_PERSONAL, ROL_SOCIO] as const;

export const rolSchema = z.enum(ROLES);

export type Rol = z.infer<typeof rolSchema>;

export type Permisos = Readonly<{
  /** Acceso total a las áreas administrativas del sistema. */
  accesoCompleto: boolean;
  /** Gestión de solicitudes, socios, cuotas y pagos. */
  gestionarSocios: boolean;
  /** Gestión de noticias, eventos, fiestas, publicidades y novedades. */
  gestionarContenido: boolean;
  /**
   * Acceso a la propia cuenta de socio. No implica acceso a beneficios:
   * esos dependen de la aprobación, membresía activa y cuotas al día.
   */
  accederCuentaSocio: boolean;
}>;

const SIN_PERMISOS: Permisos = Object.freeze({
  accesoCompleto: false,
  gestionarSocios: false,
  gestionarContenido: false,
  accederCuentaSocio: false,
});

/**
 * Matriz de permisos por rol. Los roles de personal y la condición de socio
 * se evalúan por separado: una persona que tenga ambos suma capacidades,
 * pero un rol de personal no otorga acceso a la cuenta de socio.
 */
export const PERMISOS_POR_ROL: Readonly<Record<Rol, Permisos>> = Object.freeze({
  admin_general: Object.freeze({
    accesoCompleto: true,
    gestionarSocios: true,
    gestionarContenido: true,
    accederCuentaSocio: false,
  }),
  admin_socios: Object.freeze({
    accesoCompleto: false,
    gestionarSocios: true,
    gestionarContenido: false,
    accederCuentaSocio: false,
  }),
  admin_contenido: Object.freeze({
    accesoCompleto: false,
    gestionarSocios: false,
    gestionarContenido: true,
    accederCuentaSocio: false,
  }),
  socio: Object.freeze({
    accesoCompleto: false,
    gestionarSocios: false,
    gestionarContenido: false,
    accederCuentaSocio: true,
  }),
});

export function esRol(valor: unknown): valor is Rol {
  return rolSchema.safeParse(valor).success;
}

export function esRolPersonal(valor: unknown): valor is RolPersonal {
  return rolPersonalSchema.safeParse(valor).success;
}

export function validarRolPersonal(valor: unknown): RolPersonal | null {
  const resultado = rolPersonalSchema.safeParse(valor);
  return resultado.success ? resultado.data : null;
}

/**
 * Devuelve los permisos del rol indicado. Ante un valor ausente, desconocido
 * o legado (`admin`, `contadora`, `secretaria`) falla cerrado y no otorga
 * permisos.
 */
export function obtenerPermisos(rol: Rol | null | undefined): Permisos {
  if (!rol || !esRol(rol)) {
    return SIN_PERMISOS;
  }

  return PERMISOS_POR_ROL[rol];
}

export function puedeGestionarSocios(rol: Rol | null | undefined): boolean {
  return obtenerPermisos(rol).gestionarSocios;
}

export function puedeGestionarContenido(rol: Rol | null | undefined): boolean {
  return obtenerPermisos(rol).gestionarContenido;
}

/**
 * Extrae y valida el rol de personal desde `app_metadata`.
 * Cualquier valor ausente, desconocido o legado devuelve `null` (falla cerrado).
 */
export function obtenerRolPersonalDeAppMetadata(appMetadata: unknown): RolPersonal | null {
  if (!appMetadata || typeof appMetadata !== "object") {
    return null;
  }

  const role = (appMetadata as Record<string, unknown>).role;
  return validarRolPersonal(role);
}

export function puedeGestionarSociosDesdeAppMetadata(appMetadata: unknown): boolean {
  return puedeGestionarSocios(obtenerRolPersonalDeAppMetadata(appMetadata));
}

export function puedeGestionarContenidoDesdeAppMetadata(appMetadata: unknown): boolean {
  return puedeGestionarContenido(obtenerRolPersonalDeAppMetadata(appMetadata));
}

export function tieneAccesoCompleto(rol: Rol | null | undefined): boolean {
  return obtenerPermisos(rol).accesoCompleto;
}
