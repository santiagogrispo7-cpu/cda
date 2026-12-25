"use client";

import { useEffect } from "react";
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
    console.error("Error al mostrar la sección de socios.", { digest: error.digest });
  }, [error.digest]);

  return (
    <main className="mx-auto max-w-3xl space-y-4 px-5 py-10 sm:px-8">
      <Alert variant="error" title="No pudimos mostrar la sección de socios">
        Ocurrió un problema al cargar la información. Intentá nuevamente en unos minutos.
      </Alert>
      <Button onClick={() => reset()}>Reintentar</Button>
    </main>
  );
}
