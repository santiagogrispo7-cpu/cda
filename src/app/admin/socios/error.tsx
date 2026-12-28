"use client";

import { useEffect } from "react";
import { AdminSimpleHeader } from "@/components/layout/admin-simple-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export default function SociosError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // En desarrollo, registramos el error completo en consola
    // En producción, solo registramos el digest (sin información sensible)
    const errorInfo = error.digest
      ? { mensaje: error.digest }
      : {
          mensaje: error.message,
          stack: error.stack,
        };
    console.error("Error en panel de socios:", errorInfo);
  }, [error.digest, error.message, error.stack]);

  return (
    <div className="min-h-dvh bg-background">
      <AdminSimpleHeader marcaHref="/admin/socios" />

      <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <Alert variant="error" title="No pudimos mostrar la sección de socios">
          Ocurrió un problema al cargar la información. Intentá nuevamente en unos minutos.
        </Alert>
        <Button onClick={() => reset()}>Reintentar</Button>
      </main>
    </div>
  );
}
