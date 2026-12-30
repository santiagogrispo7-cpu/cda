"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SeccionContenido } from "@/components/layout/admin-nav";
import { ETIQUETAS_SECCION_CONTENIDO } from "@/components/layout/admin-nav";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatearFecha, formatearFechaHora } from "@/lib/formatting/fecha";
import {
  ETIQUETAS_TIPO_CONTENIDO,
  type EstadoContenido,
  type EventoContenidoAdmin,
  type PublicacionAdmin,
} from "@/types/contenido";
import { AdminContenidoConfirmacion } from "./admin-contenido-confirmacion";
import { AdminContenidoForm } from "./admin-contenido-form";
import { AdminContenidoHistorial } from "./admin-contenido-historial";
import { construirUrlContenido, TIPOS_POR_SECCION } from "./admin-contenido";

export type AdminContenidoPanelProps = {
  seccion: SeccionContenido;
  estadoFiltro: EstadoContenido | null;
  publicacionesIniciales: readonly PublicacionAdmin[];
  historialInicial: Record<string, EventoContenidoAdmin[]>;
  errorCarga?: string | null;
  errorHistorial?: string | null;
};

type ModoEditor = { tipo: "crear" } | { tipo: "editar"; publicacion: PublicacionAdmin } | null;
type Confirmacion = { accion: "publicar" | "despublicar"; publicacion: PublicacionAdmin } | null;
type Feedback = { ok: true; message: string } | { ok: false; message: string } | null;

/**
 * Panel interactivo de gestión de contenido: lista, filtros de sección/estado,
 * alta y edición en texto plano, publicación/despublicación con confirmación e
 * historial de auditoría. Todas las operaciones se validan y autorizan también
 * en el servidor.
 */
export function AdminContenidoPanel({
  seccion,
  estadoFiltro,
  publicacionesIniciales,
  historialInicial,
  errorCarga = null,
  errorHistorial = null,
}: AdminContenidoPanelProps) {
  const router = useRouter();
  const [publicaciones, setPublicaciones] = useState<PublicacionAdmin[]>([
    ...publicacionesIniciales,
  ]);
  const [modoEditor, setModoEditor] = useState<ModoEditor>(null);
  const [confirmacion, setConfirmacion] = useState<Confirmacion>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const tipoSeccion = TIPOS_POR_SECCION[seccion];
  const etiquetaSeccion = ETIQUETAS_SECCION_CONTENIDO[seccion];

  function abrirCrear() {
    setConfirmacion(null);
    setFeedback(null);
    setModoEditor({ tipo: "crear" });
  }

  function abrirEditar(publicacion: PublicacionAdmin) {
    setConfirmacion(null);
    setFeedback(null);
    setModoEditor({ tipo: "editar", publicacion });
  }

  function abrirConfirmacion(accion: "publicar" | "despublicar", publicacion: PublicacionAdmin) {
    setModoEditor(null);
    setFeedback(null);
    setConfirmacion({ accion, publicacion });
  }

  function cancelarEdicion() {
    setModoEditor(null);
  }

  function cancelarConfirmacion() {
    setConfirmacion(null);
  }

  function coincideConVista(publicacion: PublicacionAdmin): boolean {
    return (
      publicacion.tipo === tipoSeccion &&
      (estadoFiltro === null || publicacion.estado === estadoFiltro)
    );
  }

  function aplicarResultado(publicacion: PublicacionAdmin, message: string) {
    setPublicaciones((previas) => {
      const restantes = previas.filter((item) => item.id !== publicacion.id);
      if (!coincideConVista(publicacion)) return restantes;
      return [publicacion, ...restantes];
    });
    setModoEditor(null);
    setConfirmacion(null);
    setFeedback({ ok: true, message });
    router.refresh();
  }

  if (errorCarga) {
    return (
      <Alert variant="error" title="No pudimos cargar las publicaciones">
        {errorCarga}
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-lg font-semibold tracking-tight text-ink">
            Publicaciones de {etiquetaSeccion}
          </h2>
          <Badge variant="neutral">{publicaciones.length}</Badge>
        </div>
        <Button onClick={abrirCrear} disabled={modoEditor !== null} className="sm:w-auto">
          Nueva publicación
        </Button>
      </div>

      {feedback ? (
        <Alert variant={feedback.ok ? "success" : "error"}>{feedback.message}</Alert>
      ) : null}

      {modoEditor ? (
        <AdminContenidoForm
          key={modoEditor.tipo === "editar" ? modoEditor.publicacion.id : "nueva"}
          publicacion={modoEditor.tipo === "editar" ? modoEditor.publicacion : null}
          tipoInicial={tipoSeccion}
          onSuccess={aplicarResultado}
          onCancel={cancelarEdicion}
        />
      ) : null}

      {confirmacion ? (
        <AdminContenidoConfirmacion
          key={`${confirmacion.accion}-${confirmacion.publicacion.id}`}
          accion={confirmacion.accion}
          publicacion={confirmacion.publicacion}
          onSuccess={aplicarResultado}
          onCancel={cancelarConfirmacion}
        />
      ) : null}

      {publicaciones.length === 0 ? (
        <EmptyState
          title={`No hay publicaciones en ${etiquetaSeccion}`}
          description={
            estadoFiltro
              ? "No hay publicaciones con el estado seleccionado. Probá cambiar el filtro."
              : "Cuando crees una publicación en esta sección, va a aparecer acá."
          }
          action={
            estadoFiltro ? (
              <ButtonLink
                href={construirUrlContenido({ seccion, estado: null })}
                variant="secondary"
              >
                Ver todas
              </ButtonLink>
            ) : (
              <Button onClick={abrirCrear} disabled={modoEditor !== null}>
                Crear publicación
              </Button>
            )
          }
        />
      ) : (
        <ul className="space-y-4">
          {publicaciones.map((publicacion) => {
            const esBorrador = publicacion.estado === "borrador";
            return (
              <li key={publicacion.id} className="min-w-0">
                <article>
                  <Card>
                    <CardHeader>
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={esBorrador ? "neutral" : "success"} dot>
                              {esBorrador ? "Borrador" : "Publicada"}
                            </Badge>
                            <Badge variant="brand">
                              {ETIQUETAS_TIPO_CONTENIDO[publicacion.tipo]}
                            </Badge>
                          </div>
                          <h3 className="font-display text-lg leading-snug font-semibold tracking-tight break-words text-ink">
                            {publicacion.titulo}
                          </h3>
                        </div>

                        <div className="flex flex-wrap gap-2 sm:shrink-0 sm:justify-end">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => abrirEditar(publicacion)}
                            disabled={modoEditor !== null || confirmacion !== null}
                          >
                            Editar
                          </Button>
                          {esBorrador ? (
                            <Button
                              size="sm"
                              onClick={() => abrirConfirmacion("publicar", publicacion)}
                              disabled={modoEditor !== null || confirmacion !== null}
                            >
                              Publicar
                            </Button>
                          ) : (
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => abrirConfirmacion("despublicar", publicacion)}
                              disabled={modoEditor !== null || confirmacion !== null}
                            >
                              Despublicar
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent>
                      <p className="text-sm leading-6 break-words text-muted">
                        {publicacion.resumen}
                      </p>

                      <dl className="mt-4 grid gap-x-6 gap-y-2 text-xs leading-5 text-muted sm:grid-cols-2">
                        <div className="min-w-0">
                          <dt className="font-medium">Última actualización</dt>
                          <dd className="break-words text-ink">
                            <time dateTime={publicacion.actualizado_en}>
                              {formatearFechaHora(publicacion.actualizado_en)}
                            </time>
                          </dd>
                        </div>
                        {publicacion.publicado_en ? (
                          <div className="min-w-0">
                            <dt className="font-medium">Publicada</dt>
                            <dd className="break-words text-ink">
                              <time dateTime={publicacion.publicado_en}>
                                {formatearFechaHora(publicacion.publicado_en)}
                              </time>
                            </dd>
                          </div>
                        ) : null}
                        {publicacion.publicado_hasta ? (
                          <div className="min-w-0">
                            <dt className="font-medium">Finaliza</dt>
                            <dd className="break-words text-ink">
                              <time dateTime={publicacion.publicado_hasta}>
                                {formatearFechaHora(publicacion.publicado_hasta)}
                              </time>
                            </dd>
                          </div>
                        ) : null}
                        {publicacion.fecha_evento ? (
                          <div className="min-w-0">
                            <dt className="font-medium">Fecha del evento</dt>
                            <dd className="break-words text-ink">
                              <time dateTime={publicacion.fecha_evento}>
                                {formatearFecha(publicacion.fecha_evento)}
                              </time>
                              {publicacion.hora_evento ? ` · ${publicacion.hora_evento}` : ""}
                            </dd>
                          </div>
                        ) : null}
                        {publicacion.lugar ? (
                          <div className="min-w-0">
                            <dt className="font-medium">Lugar</dt>
                            <dd className="break-words text-ink">{publicacion.lugar}</dd>
                          </div>
                        ) : null}
                        {publicacion.enlace_externo ? (
                          <div className="min-w-0 sm:col-span-2">
                            <dt className="font-medium">Enlace externo</dt>
                            <dd className="break-all text-ink">{publicacion.enlace_externo}</dd>
                          </div>
                        ) : null}
                      </dl>

                      <AdminContenidoHistorial eventos={historialInicial[publicacion.id] ?? []} />
                    </CardContent>
                  </Card>
                </article>
              </li>
            );
          })}
        </ul>
      )}

      {errorHistorial ? <Alert variant="error">{errorHistorial}</Alert> : null}
    </div>
  );
}
