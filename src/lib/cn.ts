export type ClassValue = string | false | null | undefined;

/**
 * Une clases condicionales descartando valores vacíos.
 */
export function cn(...classes: ClassValue[]): string {
  return classes.filter(Boolean).join(" ");
}
