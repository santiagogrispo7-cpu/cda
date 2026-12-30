"use client";

import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { extractFieldErrors } from "@/lib/validation/field-errors";
import type { PublicacionAdmin } from "@/types/contenido";
import { despublicarContenidoAction, publicarContenidoAction } from "./contenido-actions";
import {
  MENSAJE_ERROR_GENERAL_CONTENIDO,
  publicarContenidoSchema,
  type CampoContenidoFormulario,
} from "./contenido-schema";

export type AdminContenidoConfirmacionProps = {
  accion: "publicar" | "despublicar";
  publicacion: PublicacionAdmin;
  onSuccess: (publicacion: PublicacionAdmin, message: string) => void;
  onCancel: () => void;
};

const ID_TITULO = "confirmacion-contenido-titulo";
const ID_DESCRIPCION = "confirmacion-contenido-descripcion";

/**
 * Confirmación explícita para publicar o despublicar una publicación. Al
 * publicar permite definir opcionalmente la fecha de finalización.
 */
export function AdminContenidoConfirmacion({
  accion,
  publicacion,
  onSuccess,
  onCancel,
}: AdminContenidoConfirmacionProps) {
  const [publicadoHasta, setPublicadoHasta] = useState("");
  const [errorFinalizacion, setErrorFinalizacion] = useState<string | undefined>(undefined);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const esPublicar = accion === "publicar";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (enviando) return;

    setErrorGeneral(null);
    setErrorFinalizacion(undefined);

    if (esPublicar) {
      const parsed = publicarContenidoSchema.safeParse({
        id: publicacion.id,
        ...(publicadoHasta !== "" ? { publicado_hasta: publicadoHasta } : {}),
      });
      if (!parsed.success) {
        const fieldErrors = extractFieldErrors<CampoContenidoFormulario>(parsed.error);
        setErrorFinalizacion(fieldErrors.publicado_hasta ?? fieldErrors.id);
        if (!fieldErrors.publicado_hasta && !fieldErrors.id) {
          setErrorGeneral(MENSAJE_ERROR_GENERAL_CONTENIDO);
        }
        return;
      }
    }

    setEnviando(true);

    try {
      const formData = new FormData();
      formData.set("id", publicacion.id);
      if (esPublicar && publicadoHasta !== "") {
        formData.set("publicado_hasta", publicadoHasta);
      }

      const resultado = esPublicar
        ? await publicarContenidoAction(formData)
        : await despublicarContenidoAction(formData);

      if (!resultado.ok) {
        setErrorFinalizacion(resultado.fieldErrors?.publicado_hasta);
        setErrorGeneral(resultado.message);
        return;
      }

      onSuccess(resultado.publicacion, resultado.message);
    } catch {
      setErrorGeneral(MENSAJE_ERROR_GENERAL_CONTENIDO);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Card role="alertdialog" aria-labelledby={ID_TITULO} aria-describedby={ID_DESCRIPCION}>
      <CardHeader>
        <CardTitle id={ID_TITULO}>
          {esPublicar
            ? `¿Publicar «${publicacion.titulo}»?`
            : `¿Despublicar «${publicacion.titulo}»?`}
        </CardTitle>
        <CardDescription id={ID_DESCRIPCION}>
          {esPublicar
            ? "La publicación se mostrará en el inicio para todas las personas mientras esté vigente."
            : "La publicación dejará de mostrarse en el inicio y volverá a quedar como borrador. El historial se conserva."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="space-y-5" aria-busy={enviando}>
          {errorGeneral ? (
            <Alert
              variant="error"
              title={esPublicar ? "No se pudo publicar" : "No se pudo despublicar"}
            >
              {errorGeneral}
            </Alert>
          ) : null}

          {esPublicar ? (
            <Field
              id="confirmacion-publicado-hasta"
              label="Fecha de finalización (opcional)"
              error={errorFinalizacion}
              hint="Si la dejás vacía, la publicación no vence automáticamente. Se interpreta en hora de Argentina."
              className="max-w-md"
            >
              <Input
                id="confirmacion-publicado-hasta"
                name="publicado_hasta"
                type="datetime-local"
                value={publicadoHasta}
                onChange={(event) => {
                  setPublicadoHasta(event.target.value);
                  if (errorFinalizacion) setErrorFinalizacion(undefined);
                  if (errorGeneral) setErrorGeneral(null);
                }}
                disabled={enviando}
                aria-invalid={errorFinalizacion ? true : undefined}
                aria-describedby={
                  errorFinalizacion
                    ? "confirmacion-publicado-hasta-error"
                    : "confirmacion-publicado-hasta-hint"
                }
              />
            </Field>
          ) : null}

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button
              type="submit"
              variant={esPublicar ? "primary" : "danger"}
              disabled={enviando}
              className="sm:w-auto"
            >
              {enviando
                ? esPublicar
                  ? "Publicando..."
                  : "Despublicando..."
                : esPublicar
                  ? "Sí, publicar"
                  : "Sí, despublicar"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={onCancel}
              disabled={enviando}
              autoFocus
              className="sm:w-auto"
            >
              Cancelar
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
