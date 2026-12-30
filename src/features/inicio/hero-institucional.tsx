import Image from "next/image";
import { Badge } from "@/components/ui/badge";

export type HeroInstitucionalProps = {
  /** Si es `false`, muestra la portada pública para visitantes sin sesión. */
  autenticado?: boolean;
};

/**
 * Banner principal de la portada institucional. Usa la identidad y el escudo
 * real del club como imagen protagonista, sin fotografías ni datos inventados.
 */
export function HeroInstitucional({ autenticado = true }: HeroInstitucionalProps) {
  return (
    <section
      aria-labelledby="portada-titulo"
      className="brand-panel relative isolate overflow-hidden rounded-3xl text-white shadow-card"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full border-[28px] border-white/10 sm:size-96"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 -left-20 size-56 rounded-full bg-brand-500/30 blur-2xl sm:size-72"
      />

      <div className="relative z-10 grid gap-7 px-5 py-7 sm:px-8 sm:py-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-center lg:gap-12 lg:px-12 lg:py-14">
        <div className="min-w-0">
          <Badge variant="inverse" className="tracking-[0.14em] uppercase">
            Portada institucional
          </Badge>
          <h1
            id="portada-titulo"
            className="mt-4 font-display text-3xl leading-[1.05] font-semibold tracking-tight sm:text-4xl lg:text-5xl"
          >
            Club Deportivo Alsina
          </h1>
          <p className="mt-4 max-w-xl text-base leading-7 text-white/85 sm:text-lg">
            {autenticado
              ? "Noticias, eventos y novedades del club, y el acceso directo a tu espacio personal."
              : "Noticias, eventos, fiestas y novedades del club. Ingresá o creá tu cuenta para acceder a tu espacio personal."}
          </p>
          <a
            href={autenticado ? "#acceso-personal" : "#acceso-publico"}
            className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-brand-700 shadow-sm transition-colors hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {autenticado ? "Ir a mi espacio personal" : "Ingresar o crear cuenta"}
            <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="size-4 shrink-0">
              <path
                d="M8 3.5v9M4.5 9 8 12.5 11.5 9"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </a>
        </div>

        <div className="flex justify-center lg:justify-end">
          <div className="flex size-40 items-center justify-center rounded-[2rem] bg-white p-4 shadow-[0_24px_60px_-20px_rgb(0_0_0_/_0.55)] ring-1 ring-white/25 sm:size-48 lg:size-56 lg:p-5">
            <Image
              src="/brand/logo-cda.png"
              alt="Escudo del Club Deportivo Alsina"
              width={558}
              height={627}
              priority
              sizes="(min-width: 1024px) 224px, (min-width: 640px) 192px, 160px"
              className="h-full w-auto object-contain"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
