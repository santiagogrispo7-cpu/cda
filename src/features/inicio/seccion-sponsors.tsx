import Image from "next/image";
import { cn } from "@/lib/cn";
import { EncabezadoSeccion } from "./encabezado-seccion";
import {
  obtenerEnlaceWhatsApp,
  SPONSORS,
  type ContactoWhatsAppSponsor,
  type Sponsor,
} from "./sponsors";

type ContactoConEnlace = ContactoWhatsAppSponsor & { enlace: string };

function IconoWhatsApp({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      className={cn("size-4 shrink-0", className)}
    >
      <path
        d="M10 3.5a6.5 6.5 0 0 0-5.6 9.8L3.5 16.5l3.4-.9A6.5 6.5 0 1 0 10 3.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M7.6 7.7c.2-.45.4-.5.65-.5h.45c.15 0 .35.05.5.45l.45 1.05c.1.25.05.4-.1.55l-.35.4c-.1.15-.15.3-.05.5.35.65.85 1.15 1.45 1.5.2.1.35.1.5-.05l.4-.45c.15-.15.3-.2.55-.1l1.15.55c.25.1.3.25.3.45 0 .95-.7 1.5-1.45 1.6-.65.1-1.35-.05-2.15-.45-2.05-.95-3.35-2.6-3.6-3.7-.15-.55-.1-1.15.35-1.75Z"
        fill="currentColor"
      />
    </svg>
  );
}

function MarcoLogo({ sponsor, enlace }: { sponsor: Sponsor; enlace?: string }) {
  const marco = (
    <div className="flex h-28 w-full items-center justify-center overflow-hidden rounded-xl border border-line bg-white p-2.5 sm:h-32">
      <Image
        src={sponsor.logo.src}
        alt={sponsor.logo.alt}
        width={sponsor.logo.width}
        height={sponsor.logo.height}
        sizes={
          sponsor.anchoCompleto
            ? "(min-width: 1024px) 540px, 100vw"
            : "(min-width: 1024px) 260px, 50vw"
        }
        className="h-full w-full object-contain"
      />
    </div>
  );

  if (!enlace) {
    return marco;
  }

  return (
    <a
      href={enlace}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Abrir WhatsApp de ${sponsor.nombre}`}
      className="block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
    >
      {marco}
    </a>
  );
}

function TarjetaSponsor({ sponsor }: { sponsor: Sponsor }) {
  const contactos = sponsor.whatsapp
    .map((contacto) => ({ ...contacto, enlace: obtenerEnlaceWhatsApp(contacto.numero) }))
    .filter((contacto): contacto is ContactoConEnlace => contacto.enlace !== null);

  const enlacePrincipal = contactos[0]?.enlace ?? null;
  const esContactoUnico = contactos.length === 1;

  const nombre = (
    <h3 className="font-display text-sm leading-snug font-semibold tracking-tight break-words text-ink sm:text-base">
      {sponsor.nombre}
    </h3>
  );

  if (esContactoUnico && enlacePrincipal) {
    const contacto = contactos[0];

    return (
      <a
        href={enlacePrincipal}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Escribir a ${sponsor.nombre} por WhatsApp al ${contacto.telefono}`}
        className="group flex h-full min-w-0 flex-col rounded-2xl border border-line bg-surface p-3 shadow-card-sm transition-colors hover:border-brand-600/30 hover:bg-brand-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 sm:p-4"
      >
        <MarcoLogo sponsor={sponsor} />
        <div className="mt-3 flex flex-1 flex-col">
          {nombre}
          <span className="mt-auto flex min-h-11 w-full flex-col items-center justify-center gap-0.5 rounded-xl border border-brand-600/15 bg-brand-50 px-2 py-1.5 text-center text-brand-700 transition-colors group-hover:border-brand-600 group-hover:bg-brand-600 group-hover:text-white">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.08em] uppercase">
              <IconoWhatsApp className="size-3.5" />
              WhatsApp
            </span>
            <span className="text-xs font-semibold sm:text-sm">{contacto.telefono}</span>
          </span>
        </div>
      </a>
    );
  }

  return (
    <div className="flex h-full min-w-0 flex-col rounded-2xl border border-line bg-surface p-3 shadow-card-sm sm:p-4">
      <MarcoLogo sponsor={sponsor} enlace={enlacePrincipal ?? undefined} />
      <div className="mt-3 flex flex-1 flex-col">
        {nombre}
        {contactos.length > 0 ? (
          <div className="mt-auto grid grid-cols-2 gap-2 pt-3">
            {contactos.map((contacto) => (
              <a
                key={contacto.numero}
                href={contacto.enlace}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Escribir a ${sponsor.nombre} por WhatsApp al contacto ${contacto.rol?.toLowerCase() ?? "principal"} ${contacto.telefono}`}
                className="flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-brand-600/15 bg-brand-50 px-2 py-1.5 text-center text-brand-700 transition-colors hover:border-brand-600 hover:bg-brand-600 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
              >
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold tracking-[0.06em] uppercase">
                  <IconoWhatsApp className="size-3 shrink-0" />
                  {contacto.rol ?? "Contacto"}
                </span>
                <span className="text-[11px] font-semibold break-words sm:text-xs">
                  {contacto.telefono}
                </span>
              </a>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Sección institucional de sponsors. Muestra los siete logos originales en una
 * grilla mobile-first y habilita WhatsApp solo para los contactos confirmados.
 */
export function SeccionSponsors({ sponsors = SPONSORS }: { sponsors?: readonly Sponsor[] }) {
  return (
    <section aria-labelledby="sponsors-titulo" className="min-w-0 space-y-5">
      <EncabezadoSeccion
        id="sponsors-titulo"
        eyebrow="Institucional"
        titulo="Nuestros sponsors"
        descripcion="Empresas y comercios que acompañan al Club Deportivo Alsina."
      />

      <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {sponsors.map((sponsor) => (
          <li key={sponsor.id} className={cn("min-w-0", sponsor.anchoCompleto && "col-span-2")}>
            <TarjetaSponsor sponsor={sponsor} />
          </li>
        ))}
      </ul>
    </section>
  );
}
