"use client";

import { PersonalError } from "@/components/layout/personal-error";

export default function SolicitudError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <PersonalError error={error} reset={reset} seccionActiva="solicitud" permitirSolicitud />;
}
