"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { Button } from "./button";
import { Input, type InputProps } from "./input";

export type PasswordInputProps = Omit<InputProps, "type">;

/**
 * Input de contraseña con botón accesible para mostrar u ocultar el valor.
 */
export function PasswordInput({ id, className, ref, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className={cn("relative", className)}>
      <Input ref={ref} {...props} id={id} type={visible ? "text" : "password"} className="pr-24" />
      <Button
        variant="ghost"
        size="md"
        className="absolute top-1/2 right-0.5 -translate-y-1/2 px-3 text-brand-700 hover:bg-brand-50"
        aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
        aria-pressed={visible}
        aria-controls={id}
        onClick={() => setVisible((current) => !current)}
      >
        {visible ? "Ocultar" : "Mostrar"}
      </Button>
    </div>
  );
}
