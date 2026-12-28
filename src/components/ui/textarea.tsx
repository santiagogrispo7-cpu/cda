import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export type TextareaProps = ComponentProps<"textarea">;

export function Textarea({ className, ...props }: TextareaProps) {
  return (
    <textarea
      className={cn(
        "min-h-24 min-w-0 w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-base text-ink shadow-[0_1px_2px_rgb(32_35_42_/_0.03)] transition-colors placeholder:text-muted/60 hover:border-muted/40 focus:border-brand-600 focus:ring-4 focus:ring-brand-600/15 focus:outline-none disabled:cursor-not-allowed disabled:bg-background disabled:opacity-70 aria-invalid:border-brand-700 aria-invalid:focus:ring-brand-700/15",
        className,
      )}
      {...props}
    />
  );
}
