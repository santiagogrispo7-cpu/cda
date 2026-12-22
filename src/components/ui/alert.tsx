import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

type AlertVariant = "error" | "info" | "success";

export type AlertProps = ComponentProps<"div"> & {
  variant?: AlertVariant;
  title?: string;
};

const variantClasses: Record<AlertVariant, string> = {
  error: "border-brand-600/25 bg-brand-50 text-brand-700",
  info: "border-line bg-background text-ink",
  success: "border-emerald-600/25 bg-emerald-50 text-emerald-800",
};

export function Alert({
  variant = "info",
  title,
  className,
  children,
  role,
  ...props
}: AlertProps) {
  return (
    <div
      role={role ?? (variant === "error" ? "alert" : "status")}
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm",
        variantClasses[variant],
        className,
      )}
      {...props}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" className="mt-0.5 size-4 shrink-0" fill="none">
        {variant === "success" ? (
          <>
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
            <path
              d="m5.25 8.25 1.75 1.75 3.75-4"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : (
          <>
            <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
            <path
              d="M8 4.75v3.5M8 10.75v.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </>
        )}
      </svg>
      <div className="min-w-0">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn(title && "mt-0.5")}>{children}</div> : null}
      </div>
    </div>
  );
}
