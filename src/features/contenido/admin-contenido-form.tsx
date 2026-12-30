"use client";

import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { extractFieldErrors } from "@/lib/validation/field-errors";
import { isoAFechaHoraLocalClub } from "@/lib/formatting/fecha";
import {
  ETIQUETAS_TIPO_CONTENIDO,
  TIPOS_CONTENIDO,
  type PublicacionAdmin,
  type TipoContenido,
} from "@/types/contenido";
import { actualizarContenidoAction, crearContenidoAction } from "./contenido-actions";
import {
  MENSAJES_CONTENIDO,
  MENSAJE_ERROR_GENERAL_CONTENIDO,
  actualizarContenidoSchema,
  contenidoInputSchema,
  type CampoContenidoFormulario,
} from "./contenido-schema";

export type AdminContenidoFormProps = {
  /** Publicación a editar; `null` para crear una nueva. */
  publicacion: PublicacionAdmin | null;
  /** Tipo preseleccionado al crear desde una sección. */
  tipoInicial: TipoContenido;
  onSuccess: (publicacion: PublicacionAdmin, message: string) => void;
  onCancel: () => void;
};

type ValoresFormulario = {
  tipo: TipoContenido;
  titulo: string;
  resumen: string;
  cuerpo: string;
  fecha_evento: string;
  hora_evento: string;
  lugar: string;
  enlace_externo: string;
  publicado_hasta: string;
};

type ErroresCampo = Partial<Record<CampoContenidoFormulario, string>>;

function valoresIniciales(
  publicacion: PublicacionAdmin | null,
  tipoInicial: TipoContenido,
): ValoresFormulario {
  return {
    tipo: publicacion?.tipo ?? tipoInicial,
    titulo: publicacion?.titulo ?? "",
    resumen: publicacion?.resumen ?? "",
    cuerpo: publicacion?.cuerpo ?? "",
    fecha_evento: publicacion?.fecha_evento ?? "",
    hora_evento: publicacion?.hora_evento ?? "",
    lugar: publicacion?.lugar ?? "",
    enlace_externo: publicacion?.enlace_externo ?? "",
    publicado_hasta:
      publicacion?.estado === "publicado"
        ? isoAFechaHoraLocalClub(publicacion.publicado_hasta)
        : "",
  };
}

function descripcionAyuda(id: string, error: string | undefined, hint?: string) {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

/**
 * Formulario de alta y edición de contenido en texto plano. Valida con los
 * mismos esquemas Zod que el servidor y muestra errores por campo en español.
 */
export function AdminContenidoForm({
  publicacion,
  tipoInicial,
  onSuccess,
  onCancel,
}: AdminContenidoFormProps) {
  const esEdicion = publicacion !== null;
  const [valores, setValores] = useState<ValoresFormulario>(() =>
    valoresIniciales(publicacion, tipoInicial),
  );
  const [errores, setErrores] = useState<ErroresCampo>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const esEvento = valores.tipo === "evento" || valores.tipo === "fiesta";
  const esPublicidad = valores.tipo === "publicidad";
  const esPublicacionPublicada = publicacion?.estado === "publicado";

  function actualizarCampo(campo: keyof ValoresFormulario, valor: string) {
    setValores((previos) => ({ ...previos, [campo]: valor }));
    if (campo in errores) {
      setErrores((previos) => {
        const siguientes = { ...previos };
        delete siguientes[campo as CampoContenidoFormulario];
        return siguientes;
      });
    }
    if (errorGeneral) setErrorGeneral(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (enviando) return;

    setErrorGeneral(null);

    const candidato = {
      tipo: valores.tipo,
      titulo: valores.titulo,
      resumen: valores.resumen,
      cuerpo: valores.cuerpo,
      fecha_evento: esEvento ? valores.fecha_evento : "",
      hora_evento: esEvento ? valores.hora_evento : "",
      lugar: esEvento ? valores.lugar : "",
      enlace_externo: esPublicidad ? valores.enlace_externo : "",
    };

    if (esEdicion) {
      const parsed = actualizarContenidoSchema.safeParse({
        id: publicacion.id,
        ...candidato,
        ...(esPublicacionPublicada ? { publicado_hasta: valores.publicado_hasta } : {}),
      });

      if (!parsed.success) {
        const fieldErrors = extractFieldErrors<CampoContenidoFormulario>(parsed.error);
        setErrores(fieldErrors);
        setErrorGeneral(MENSAJES_CONTENIDO.revisarDatos);
        return;
      }
    } else {
      const parsed = contenidoInputSchema.safeParse(candidato);
      if (!parsed.success) {
        const fieldErrors = extractFieldErrors<CampoContenidoFormulario>(parsed.error);
        setErrores(fieldErrors);
        setErrorGeneral(MENSAJES_CONTENIDO.revisarDatos);
        return;
      }
    }

    setErrores({});
    setEnviando(true);

    try {
      const formData = new FormData();
      if (publicacion) formData.set("id", publicacion.id);
      formData.set("tipo", candidato.tipo);
      formData.set("titulo", candidato.titulo);
      formData.set("resumen", candidato.resumen);
      formData.set("cuerpo", candidato.cuerpo);
      formData.set("fecha_evento", candidato.fecha_evento);
      formData.set("hora_evento", candidato.hora_evento);
      formData.set("lugar", candidato.lugar);
      formData.set("enlace_externo", candidato.enlace_externo);
      if (esEdicion && esPublicacionPublicada) {
        formData.set("publicado_hasta", valores.publicado_hasta);
      }

      const resultado = esEdicion
        ? await actualizarContenidoAction(formData)
        : await crearContenidoAction(formData);

      if (!resultado.ok) {
        if (resultado.fieldErrors) {
          setErrores(resultado.fieldErrors);
        }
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
    <Card>
      <CardHeader>
        <CardTitle>{esEdicion ? "Editar publicación" : "Nueva publicación"}</CardTitle>
        <CardDescription>
          {esEdicion
            ? "Modificá los datos de la publicación. Los cambios quedan registrados en el historial."
            : "Completá los datos para guardar la publicación como borrador. Después vas a poder publicarla."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="space-y-5" aria-busy={enviando}>
          {errorGeneral ? (
            <Alert variant="error" title="No se pudo guardar la publicación">
              {errorGeneral}
            </Alert>
          ) : null}

          <div className="grid gap-5 sm:grid-cols-2">
            <Field id="contenido-tipo" label="Tipo de contenido" error={errores.tipo}>
              <Select
                id="contenido-tipo"
                name="tipo"
                value={valores.tipo}
                onChange={(event) => actualizarCampo("tipo", event.target.value)}
                disabled={enviando}
                aria-invalid={errores.tipo ? true : undefined}
                aria-describedby={descripcionAyuda("contenido-tipo", errores.tipo)}
              >
                {TIPOS_CONTENIDO.map((tipo) => (
                  <option key={tipo} value={tipo}>
                    {ETIQUETAS_TIPO_CONTENIDO[tipo]}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              id="contenido-titulo"
              label="Título"
              error={errores.titulo}
              hint="Hasta 200 caracteres."
            >
              <Input
                id="contenido-titulo"
                name="titulo"
                type="text"
                autoComplete="off"
                maxLength={200}
                value={valores.titulo}
                onChange={(event) => actualizarCampo("titulo", event.target.value)}
                disabled={enviando}
                aria-invalid={errores.titulo ? true : undefined}
                aria-describedby={descripcionAyuda(
                  "contenido-titulo",
                  errores.titulo,
                  "Hasta 200 caracteres.",
                )}
              />
            </Field>
          </div>

          <Field
            id="contenido-resumen"
            label="Resumen"
            error={errores.resumen}
            hint="Texto breve que se muestra en la portada. Hasta 500 caracteres."
          >
            <Textarea
              id="contenido-resumen"
              name="resumen"
              rows={3}
              maxLength={500}
              value={valores.resumen}
              onChange={(event) => actualizarCampo("resumen", event.target.value)}
              disabled={enviando}
              aria-invalid={errores.resumen ? true : undefined}
              aria-describedby={descripcionAyuda(
                "contenido-resumen",
                errores.resumen,
                "Texto breve que se muestra en la portada. Hasta 500 caracteres.",
              )}
            />
          </Field>

          <Field
            id="contenido-cuerpo"
            label="Cuerpo"
            error={errores.cuerpo}
            hint="Texto plano: se conservan los saltos de línea y no se interpreta HTML. Hasta 10000 caracteres."
          >
            <Textarea
              id="contenido-cuerpo"
              name="cuerpo"
              rows={8}
              maxLength={10000}
              value={valores.cuerpo}
              onChange={(event) => actualizarCampo("cuerpo", event.target.value)}
              disabled={enviando}
              aria-invalid={errores.cuerpo ? true : undefined}
              aria-describedby={descripcionAyuda(
                "contenido-cuerpo",
                errores.cuerpo,
                "Texto plano: se conservan los saltos de línea y no se interpreta HTML. Hasta 10000 caracteres.",
              )}
            />
          </Field>

          {esEvento ? (
            <fieldset className="space-y-3 rounded-xl border border-line bg-background/50 p-4 sm:p-5">
              <legend className="px-1 text-sm font-semibold text-ink">
                Datos de {valores.tipo === "fiesta" ? "la fiesta" : "el evento"}
              </legend>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field
                  id="contenido-fecha-evento"
                  label="Fecha del evento"
                  error={errores.fecha_evento}
                >
                  <Input
                    id="contenido-fecha-evento"
                    name="fecha_evento"
                    type="date"
                    value={valores.fecha_evento}
                    onChange={(event) => actualizarCampo("fecha_evento", event.target.value)}
                    disabled={enviando}
                    aria-invalid={errores.fecha_evento ? true : undefined}
                    aria-describedby={descripcionAyuda(
                      "contenido-fecha-evento",
                      errores.fecha_evento,
                    )}
                  />
                </Field>

                <Field
                  id="contenido-hora-evento"
                  label="Hora del evento (opcional)"
                  error={errores.hora_evento}
                  hint="Formato de 24 horas, por ejemplo 19:30."
                >
                  <Input
                    id="contenido-hora-evento"
                    name="hora_evento"
                    type="time"
                    value={valores.hora_evento}
                    onChange={(event) => actualizarCampo("hora_evento", event.target.value)}
                    disabled={enviando}
                    aria-invalid={errores.hora_evento ? true : undefined}
                    aria-describedby={descripcionAyuda(
                      "contenido-hora-evento",
                      errores.hora_evento,
                      "Formato de 24 horas, por ejemplo 19:30.",
                    )}
                  />
                </Field>
              </div>

              <Field
                id="contenido-lugar"
                label="Lugar (opcional)"
                error={errores.lugar}
                hint="Hasta 200 caracteres."
              >
                <Input
                  id="contenido-lugar"
                  name="lugar"
                  type="text"
                  autoComplete="off"
                  maxLength={200}
                  value={valores.lugar}
                  onChange={(event) => actualizarCampo("lugar", event.target.value)}
                  disabled={enviando}
                  aria-invalid={errores.lugar ? true : undefined}
                  aria-describedby={descripcionAyuda(
                    "contenido-lugar",
                    errores.lugar,
                    "Hasta 200 caracteres.",
                  )}
                />
              </Field>
            </fieldset>
          ) : null}

          {esPublicidad ? (
            <Field
              id="contenido-enlace"
              label="Enlace externo (opcional)"
              error={errores.enlace_externo}
              hint="Debe comenzar con http:// o https://. Hasta 500 caracteres."
            >
              <Input
                id="contenido-enlace"
                name="enlace_externo"
                type="url"
                inputMode="url"
                autoComplete="off"
                maxLength={500}
                placeholder="https://ejemplo.org"
                value={valores.enlace_externo}
                onChange={(event) => actualizarCampo("enlace_externo", event.target.value)}
                disabled={enviando}
                aria-invalid={errores.enlace_externo ? true : undefined}
                aria-describedby={descripcionAyuda(
                  "contenido-enlace",
                  errores.enlace_externo,
                  "Debe comenzar con http:// o https://. Hasta 500 caracteres.",
                )}
              />
            </Field>
          ) : null}

          {esEdicion && esPublicacionPublicada ? (
            <Field
              id="contenido-publicado-hasta"
              label="Fecha de finalización (opcional)"
              error={errores.publicado_hasta}
              hint="Si la dejás vacía, la publicación no vence automáticamente. Se interpreta en hora de Argentina."
            >
              <Input
                id="contenido-publicado-hasta"
                name="publicado_hasta"
                type="datetime-local"
                value={valores.publicado_hasta}
                onChange={(event) => actualizarCampo("publicado_hasta", event.target.value)}
                disabled={enviando}
                aria-invalid={errores.publicado_hasta ? true : undefined}
                aria-describedby={descripcionAyuda(
                  "contenido-publicado-hasta",
                  errores.publicado_hasta,
                  "Si la dejás vacía, la publicación no vence automáticamente. Se interpreta en hora de Argentina.",
                )}
              />
            </Field>
          ) : null}

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button type="submit" disabled={enviando} className="sm:w-auto">
              {enviando ? "Guardando..." : esEdicion ? "Guardar cambios" : "Guardar como borrador"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={onCancel}
              disabled={enviando}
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
