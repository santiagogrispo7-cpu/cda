import { ETIQUETAS_ACCION_CONTENIDO, type EventoContenidoAdmin } from "@/types/contenido";
import { formatearFechaHora } from "@/lib/formatting/fecha";
import { formatearDetalleEventoContenido } from "./admin-contenido";

export type AdminContenidoHistorialProps = {
  eventos: readonly EventoContenidoAdmin[];
};

/**
 * Historial de auditoría de una publicación. Muestra solo acción, fecha, actor
 * y detalle mínimo; nunca se expone en la vista pública.
 */
export function AdminContenidoHistorial({ eventos }: AdminContenidoHistorialProps) {
  return (
    <details className="group mt-4 rounded-xl border border-line bg-background/50">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
        <span>Historial de cambios ({eventos.length})</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180"
        >
          <path
            d="m4 6 4 4 4-4"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </summary>

      <div className="border-t border-line px-3.5 py-3">
        {eventos.length === 0 ? (
          <p className="text-sm leading-6 text-muted">Sin eventos registrados.</p>
        ) : (
          <ol className="space-y-3">
            {eventos.map((evento) => {
              const detalle = formatearDetalleEventoContenido(evento);
              return (
                <li key={evento.id} className="min-w-0 text-sm leading-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="font-medium text-ink">
                      {ETIQUETAS_ACCION_CONTENIDO[evento.accion]}
                    </span>
                    <time dateTime={evento.creado_en} className="text-xs text-muted">
                      {formatearFechaHora(evento.creado_en)}
                    </time>
                  </div>
                  {detalle ? <p className="break-words text-muted">{detalle}</p> : null}
                  <p className="text-xs break-all text-muted">
                    Actor: <span className="font-mono">{evento.actor_user_id}</span>
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </details>
  );
}
