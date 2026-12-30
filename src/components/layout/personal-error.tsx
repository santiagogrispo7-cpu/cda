"use client";

import { useEffect } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PersonalShell } from "./personal-shell";
import type { SeccionPersonal } from "./personal-nav";

export type PersonalErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
  seccionActiva?: SeccionPersonal | null;
  permitirSolicitud?: boolean;
  permitirPortal?: boolean;
  /** Si es `false`, usa la cabecera y los textos públicos institucionales. */
  autenticado?: boolean;
};

/**
 * Estado de error seguro para las rutas personales y la portada pública. No
 * muestra detalles internos al usuario y registra solo información no sensible.
 */
export function PersonalError({
  error,
  reset,
  seccionActiva,
  permitirSolicitud = false,
  permitirPortal = false,
  autenticado = true,
}: PersonalErrorProps) {
  useEffect(() => {
    const contexto = autenticado
      ? "Error en el espacio personal."
      : "Error en el sitio institucional.";

    if (process.env.NODE_ENV === "development") {
      console.error(contexto, error);
      return;
    }

    console.error(contexto, {
      digest: error.digest ?? null,
    });
  }, [autenticado, error]);

  return (
    <PersonalShell
      autenticado={autenticado}
      seccionActiva={seccionActiva}
      permitirSolicitud={permitirSolicitud}
      permitirPortal={permitirPortal}
    >
      <div className="max-w-2xl">
        <Card>
          <CardHeader>
            <CardTitle>No pudimos mostrar esta página</CardTitle>
            <CardDescription>
              {autenticado
                ? "Tu sesión sigue activa. Podés reintentar o volver a tu espacio personal."
                : "No pudimos cargar el contenido del inicio. Podés reintentar en unos minutos."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert variant="error" title="Ocurrió un problema inesperado">
              {autenticado
                ? "Intentá nuevamente en unos minutos. Si el problema continúa, cerrá sesión y volvé a ingresar."
                : "Intentá nuevamente en unos minutos."}
            </Alert>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <Button onClick={() => reset()} size="lg" fullWidth className="sm:w-auto">
                Reintentar
              </Button>
              <ButtonLink
                href="/inicio"
                variant="secondary"
                size="lg"
                fullWidth
                className="sm:w-auto"
              >
                Volver al inicio
              </ButtonLink>
            </div>
          </CardContent>
        </Card>
      </div>
    </PersonalShell>
  );
}
