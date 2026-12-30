import { EmptyState } from "@/components/ui/empty-state";
import { formatearFecha } from "@/lib/formatting/fecha";
import {
  obtenerEnlaceSeguro,
  type EventoPublico,
  type FiestaPublica,
  type NoticiaPublica,
  type NovedadPublica,
  type PublicidadPublica,
} from "./contenido-publico";
import { EncabezadoSeccion } from "./encabezado-seccion";

/**
 * Muestra el cuerpo en texto plano dentro de un desplegable. React escapa el
 * contenido: nunca se interpreta HTML ni se usan imágenes en esta etapa.
 */
function DetalleCuerpo({ titulo, cuerpo }: { titulo: string; cuerpo: string }) {
  return (
    <details className="group mt-2">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-brand-700 underline-offset-4 transition-colors hover:text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600">
        Leer más
        <span className="sr-only">: {titulo}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          className="size-4 shrink-0 transition-transform group-open:rotate-180"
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
      <p className="mt-1 text-sm leading-6 break-words whitespace-pre-line text-muted">{cuerpo}</p>
    </details>
  );
}

function NoticiaCard({ noticia }: { noticia: NoticiaPublica }) {
  return (
    <article className="flex h-full min-w-0 flex-col gap-2.5 rounded-2xl border border-line bg-surface p-4 shadow-card-sm transition-shadow hover:shadow-card sm:p-5">
      <time
        dateTime={noticia.fecha}
        className="text-xs font-medium tracking-wide text-muted uppercase"
      >
        {formatearFecha(noticia.fecha)}
      </time>
      <h3 className="font-display text-lg leading-snug font-semibold tracking-tight break-words text-ink">
        {noticia.titulo}
      </h3>
      <p className="text-sm leading-6 break-words text-muted">{noticia.resumen}</p>
      <DetalleCuerpo titulo={noticia.titulo} cuerpo={noticia.cuerpo} />
    </article>
  );
}

export function SeccionNoticias({ noticias }: { noticias: readonly NoticiaPublica[] }) {
  return (
    <section aria-labelledby="noticias-titulo" className="min-w-0 space-y-5">
      <EncabezadoSeccion
        id="noticias-titulo"
        eyebrow="Actualidad"
        titulo="Últimas noticias"
        descripcion="Las noticias institucionales que el club publica en su portada."
      />

      {noticias.length === 0 ? (
        <EmptyState
          title="Todavía no hay noticias publicadas"
          description="Cuando el club publique noticias, las vas a encontrar en este espacio."
        />
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {noticias.map((noticia) => (
            <li key={noticia.id} className="min-w-0">
              <NoticiaCard noticia={noticia} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ActividadCard({
  actividad,
  etiqueta,
}: {
  actividad: EventoPublico | FiestaPublica;
  etiqueta: string;
}) {
  return (
    <article className="flex h-full min-w-0 items-start gap-4 rounded-2xl border border-line bg-surface p-4 shadow-card-sm sm:p-5">
      <div
        aria-hidden="true"
        className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700"
      >
        <svg viewBox="0 0 20 20" fill="none" className="size-5">
          <rect
            x="3.25"
            y="4.75"
            width="13.5"
            height="12"
            rx="2.5"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M3.25 8.25h13.5M6.75 3.25v3M13.25 3.25v3"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="text-xs font-semibold tracking-wide text-brand-700 uppercase">
          {etiqueta}
          {" · "}
          <time dateTime={actividad.fecha}>{formatearFecha(actividad.fecha)}</time>
          {actividad.hora ? <span className="text-muted"> · {actividad.hora}</span> : null}
        </p>
        <h3 className="font-display text-lg leading-snug font-semibold tracking-tight break-words text-ink">
          {actividad.titulo}
        </h3>
        {actividad.lugar ? (
          <p className="text-sm font-medium break-words text-ink/80">{actividad.lugar}</p>
        ) : null}
        <p className="text-sm leading-6 break-words text-muted">{actividad.resumen}</p>
        <DetalleCuerpo titulo={actividad.titulo} cuerpo={actividad.cuerpo} />
      </div>
    </article>
  );
}

export function SeccionEventos({ eventos }: { eventos: readonly EventoPublico[] }) {
  return (
    <section aria-labelledby="eventos-titulo" className="min-w-0 space-y-5">
      <EncabezadoSeccion
        id="eventos-titulo"
        eyebrow="Agenda"
        titulo="Próximos eventos"
        descripcion="Las actividades y encuentros programados por el club."
      />

      {eventos.length === 0 ? (
        <EmptyState
          title="Todavía no hay eventos publicados"
          description="Cuando el club publique eventos, los vas a encontrar en esta agenda."
        />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {eventos.map((evento) => (
            <li key={evento.id} className="min-w-0">
              <ActividadCard actividad={evento} etiqueta="Evento" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function SeccionFiestas({ fiestas }: { fiestas: readonly FiestaPublica[] }) {
  return (
    <section aria-labelledby="fiestas-titulo" className="min-w-0 space-y-5">
      <EncabezadoSeccion
        id="fiestas-titulo"
        eyebrow="Celebraciones"
        titulo="Fiestas del club"
        descripcion="Las fiestas y celebraciones organizadas por el club."
      />

      {fiestas.length === 0 ? (
        <EmptyState
          title="Todavía no hay fiestas publicadas"
          description="Cuando el club publique fiestas, las vas a encontrar en este espacio."
        />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {fiestas.map((fiesta) => (
            <li key={fiesta.id} className="min-w-0">
              <ActividadCard actividad={fiesta} etiqueta="Fiesta" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function NovedadItem({ novedad }: { novedad: NovedadPublica }) {
  return (
    <article className="min-w-0 rounded-2xl border border-line bg-surface p-4 shadow-card-sm sm:p-5">
      <time
        dateTime={novedad.fecha}
        className="text-xs font-medium tracking-wide text-brand-700 uppercase"
      >
        {formatearFecha(novedad.fecha)}
      </time>
      <h3 className="mt-1.5 font-display text-base leading-snug font-semibold tracking-tight break-words text-ink sm:text-lg">
        {novedad.titulo}
      </h3>
      <p className="mt-1.5 text-sm leading-6 break-words text-muted">{novedad.resumen}</p>
      <DetalleCuerpo titulo={novedad.titulo} cuerpo={novedad.cuerpo} />
    </article>
  );
}

export function SeccionNovedades({ novedades }: { novedades: readonly NovedadPublica[] }) {
  return (
    <section aria-labelledby="novedades-titulo" className="min-w-0 space-y-5">
      <EncabezadoSeccion
        id="novedades-titulo"
        eyebrow="Comunicaciones"
        titulo="Novedades"
        descripcion="Avisos breves y novedades del club."
      />

      {novedades.length === 0 ? (
        <EmptyState
          compact
          title="Sin novedades por ahora"
          description="Las comunicaciones breves del club se van a mostrar en este espacio."
        />
      ) : (
        <ul className="space-y-3">
          {novedades.map((novedad) => (
            <li key={novedad.id} className="min-w-0">
              <NovedadItem novedad={novedad} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PublicidadCard({ publicidad }: { publicidad: PublicidadPublica }) {
  const enlaceSeguro = obtenerEnlaceSeguro(publicidad.enlace);

  return (
    <article className="flex h-full min-w-0 flex-col gap-2 rounded-2xl border border-line bg-surface p-4 shadow-card-sm sm:p-5">
      <p className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">Publicidad</p>
      <h3 className="font-display text-lg leading-snug font-semibold tracking-tight break-words text-ink">
        {publicidad.titulo}
      </h3>
      <p className="text-sm leading-6 break-words text-muted">{publicidad.resumen}</p>
      <DetalleCuerpo titulo={publicidad.titulo} cuerpo={publicidad.cuerpo} />
      {enlaceSeguro ? (
        <a
          href={enlaceSeguro}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-medium text-brand-700 underline-offset-4 transition-colors hover:text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          Conocer más
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="size-4 shrink-0">
            <path
              d="M6.5 3.5h6v6M12.5 3.5 4 12"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </a>
      ) : null}
    </article>
  );
}

export function SeccionPublicidades({
  publicidades,
}: {
  publicidades: readonly PublicidadPublica[];
}) {
  return (
    <section aria-labelledby="publicidades-titulo" className="min-w-0 space-y-5">
      <EncabezadoSeccion
        id="publicidades-titulo"
        eyebrow="Auspiciantes"
        titulo="Publicidades"
        descripcion="Espacios de publicidad y auspiciantes del club."
      />

      {publicidades.length === 0 ? (
        <EmptyState
          compact
          title="Sin publicidades por ahora"
          description="Cuando el club publique publicidades o auspiciantes, van a aparecer en este espacio."
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {publicidades.map((publicidad) => (
            <li key={publicidad.id} className="min-w-0">
              <PublicidadCard publicidad={publicidad} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
