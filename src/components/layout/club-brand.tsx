import Image from "next/image";
import { cn } from "@/lib/cn";

export type ClubBrandProps = {
  className?: string;
  tone?: "inverse" | "default";
};

/**
 * Marca institucional: escudo original del club + nombre.
 * `inverse` se usa sobre fondos rojos; `default` sobre fondos claros.
 */
export function ClubBrand({ className, tone = "inverse" }: ClubBrandProps) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-sm">
        <Image
          src="/brand/logo-cda.png"
          alt=""
          width={558}
          height={627}
          priority
          className="h-full w-full object-contain"
        />
      </span>
      <span
        className={cn(
          "font-display text-base leading-tight font-semibold tracking-wide sm:text-lg",
          tone === "inverse" ? "text-white" : "text-ink",
        )}
      >
        Club Deportivo Alsina
      </span>
    </div>
  );
}
