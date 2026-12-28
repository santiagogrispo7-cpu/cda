import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export type BadgeVariant = "brand" | "neutral" | "inverse" | "success" | "warning" | "danger";

export type BadgeProps = ComponentProps<"span"> & {
  variant?: BadgeVariant;
  /** Muestra un punto de estado decorativo antes del texto. */
  dot?: boolean;
};

const variantClasses: Record<BadgeVariant, string> = {
  brand: "border-brand-600/20 bg-brand-50 text-brand-700",
  neutral: "border-line bg-background text-muted",
  inverse: "border-white/20 bg-white/10 text-white",
  success: "border-emerald-600/20 bg-emerald-50 text-emerald-800",
  warning: "border-amber-500/30 bg-amber-50 text-amber-800",
  danger: "border-brand-600/25 bg-brand-50 text-brand-800",
};

const dotClasses: Record<BadgeVariant, string> = {
  brand: "bg-brand-600",
  neutral: "bg-muted/60",
  inverse: "bg-white",
  success: "bg-emerald-600",
  warning: "bg-amber-500",
  danger: "bg-brand-600",
};

export function Badge({
  variant = "brand",
  dot = false,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs leading-none font-medium",
        variantClasses[variant],
        className,
      )}
      {...props}
    >
      {dot ? (
        <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", dotClasses[variant])} />
      ) : null}
      {children}
    </span>
  );
}
