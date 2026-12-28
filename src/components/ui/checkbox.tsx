import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export type CheckboxProps = ComponentProps<"input">;

export function Checkbox({ className, ...props }: CheckboxProps) {
  return (
    <input
      type="checkbox"
      className={cn(
        "size-5 shrink-0 cursor-pointer rounded-md border border-line accent-brand-600 focus-visible:ring-4 focus-visible:ring-brand-600/15 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-brand-700",
        className,
      )}
      {...props}
    />
  );
}
