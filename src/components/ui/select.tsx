import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export type SelectProps = ComponentProps<"select">;

export function Select({ className, ...props }: SelectProps) {
  return (
    <select
      className={cn(
        "h-11 min-w-0 w-full rounded-xl border border-line bg-white px-3 text-base text-ink shadow-[0_1px_2px_rgb(32_35_42_/_0.03)] transition-colors hover:border-muted/40 focus:border-brand-600 focus:ring-4 focus:ring-brand-600/15 focus:outline-none disabled:cursor-not-allowed disabled:bg-background disabled:opacity-70 aria-invalid:border-brand-700",
        className,
      )}
      {...props}
    />
  );
}
