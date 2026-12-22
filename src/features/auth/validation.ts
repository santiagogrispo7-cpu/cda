export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function getEmailError(email: string): string | undefined {
  const normalized = email.trim();

  if (!normalized) {
    return "Ingresá tu correo electrónico.";
  }

  if (!EMAIL_PATTERN.test(normalized)) {
    return "Ingresá un correo electrónico válido.";
  }

  return undefined;
}

export function getRequiredError(value: string, message: string): string | undefined {
  return value.trim() ? undefined : message;
}
