"use client";

import { PersonalError } from "@/components/layout/personal-error";

export default function InicioError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <PersonalError error={error} reset={reset} seccionActiva="inicio" autenticado={false} />;
}
