import Image from "next/image";
import Link from "next/link";
import type { MouseEventHandler } from "react";
import { cn } from "@/lib/cn";

export type ClubBrandProps = {
  className?: string;
  tone?: "inverse" | "default";
  /** Subtítulo institucional debajo del nombre del club (por ejemplo, "Administración"). */
  subtitulo?: string;
  /** Si se indica, la marca funciona como enlace. */
  href?: string;
  /** Acción adicional al pulsar la marca cuando funciona como enlace. */
  onClick?: MouseEventHandler<HTMLAnchorElement>;
};

/**
 * Marca institucional: escudo original del club + nombre y subtítulo opcional debajo.
 * `inverse` se usa sobre fondos rojos; `default` sobre fondos claros.
 */
export function ClubBrand({
  className,
  tone = "inverse",
  subtitulo,
  href,
  onClick,
}: ClubBrandProps) {
  const content = (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-sm ring-1 ring-black/5 sm:size-11 lg:size-12">
        <Image
          src="/brand/logo-cda.png"
          alt=""
          width={558}
          height={627}
          priority
          className="h-full w-full object-contain"
        />
      </span>
      <span className="flex min-w-0 flex-col">
        <span
          className={cn(
            "font-display text-sm leading-tight font-semibold tracking-wide sm:text-base lg:text-lg",
            tone === "inverse" ? "text-white" : "text-ink",
          )}
        >
          Club Deportivo Alsina
        </span>
        {subtitulo ? (
          <span
            className={cn(
              "mt-0.5 text-[11px] leading-tight font-medium tracking-[0.14em] uppercase sm:text-xs",
              tone === "inverse" ? "text-white/70" : "text-muted",
            )}
          >
            {subtitulo}
          </span>
        ) : null}
      </span>
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        onClick={onClick}
        className={cn(
          "inline-flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl transition-opacity hover:opacity-90 sm:gap-3",
          className,
        )}
      >
        {content}
      </Link>
    );
  }

  return (
    <div className={cn("flex min-h-11 min-w-0 items-center gap-2.5 sm:gap-3", className)}>
      {content}
    </div>
  );
}
