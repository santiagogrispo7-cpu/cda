export type AuthErrorLike = {
  message?: string;
  status?: number;
  code?: string;
};

export function esErrorRateLimit(error: AuthErrorLike): boolean {
  const message = error.message?.toLowerCase() ?? "";
  const code = error.code?.toLowerCase() ?? "";

  return (
    error.status === 429 ||
    code.includes("rate_limit") ||
    message.includes("rate limit") ||
    message.includes("too many requests")
  );
}

export function logAuthError(contexto: string, error: AuthErrorLike): void {
  console.error(contexto, { status: error.status, code: error.code });
}
