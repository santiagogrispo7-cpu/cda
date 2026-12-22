import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

type BadgeVariant = "brand" | "neutral" | "inverse";

export type BadgeProps = ComponentProps<"span"> & {
  variant?: BadgeVariant;
};

const variantClasses: Record<BadgeVariant, string> = {
  brand: "border-brand-600/20 bg-brand-50 text-brand-700",
  neutral: "border-line bg-background text-muted",
  inverse: "border-white/20 bg-white/10 text-white",
};

export function Badge({ variant = "brand", className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  );
}
