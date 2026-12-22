import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@/lib/cn";

type HeadingElement = "h1" | "h2" | "h3";
type HeadingSize = "md" | "lg" | "xl";

export type HeadingProps = ComponentPropsWithoutRef<"h2"> & {
  as?: HeadingElement;
  size?: HeadingSize;
};

const headingSizeClasses: Record<HeadingSize, string> = {
  md: "text-xl leading-tight font-semibold tracking-tight",
  lg: "text-2xl leading-tight font-semibold tracking-tight sm:text-3xl",
  xl: "text-4xl leading-[1.05] font-semibold tracking-tight sm:text-5xl",
};

export function Heading({ as: Tag = "h2", size = "lg", className, ...props }: HeadingProps) {
  return (
    <Tag className={cn("font-display text-ink", headingSizeClasses[size], className)} {...props} />
  );
}

type TextElement = "p" | "span" | "div";
type TextSize = "sm" | "md" | "lg";
type TextTone = "default" | "muted" | "inverse" | "brand";

export type TextProps = ComponentPropsWithoutRef<"p"> & {
  as?: TextElement;
  size?: TextSize;
  tone?: TextTone;
};

const textSizeClasses: Record<TextSize, string> = {
  sm: "text-sm",
  md: "text-base",
  lg: "text-base sm:text-lg",
};

const textToneClasses: Record<TextTone, string> = {
  default: "text-ink",
  muted: "text-muted",
  inverse: "text-white/80",
  brand: "text-brand-700",
};

export function Text({
  as: Tag = "p",
  size = "md",
  tone = "default",
  className,
  ...props
}: TextProps) {
  return (
    <Tag
      className={cn("leading-7", textSizeClasses[size], textToneClasses[tone], className)}
      {...props}
    />
  );
}
