"use client";

import { useEffect } from "react";
import { AdminSimpleHeader } from "@/components/layout/admin-simple-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export default function ContenidoError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // En desarrollo registramos el error completo; en producción solo el digest
    // para no exponer información sensible en los registros.
    const errorInfo = error.digest
      ? { mensaje: error.digest }
      : {
          mensaje: error.message,
          stack: error.stack,
        };
    console.error("Error en panel de contenido:", errorInfo);
  }, [error.digest, error.message, error.stack]);

  return (
    <div className="min-h-dvh bg-background">
      <AdminSimpleHeader marcaHref="/admin/contenido" />

      <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <Alert variant="error" title="No pudimos mostrar la sección de contenido">
          Ocurrió un problema al cargar la información. Intentá nuevamente en unos minutos.
        </Alert>
        <Button onClick={() => reset()}>Reintentar</Button>
      </main>
    </div>
  );
}
