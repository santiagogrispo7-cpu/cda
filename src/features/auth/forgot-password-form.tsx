"use client";

import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TextLink } from "@/components/ui/text-link";
import { getEmailError } from "./validation";

export type ForgotPasswordFormProps = {
  resetHref?: string;
};

export function ForgotPasswordForm({
  resetHref = "/restablecer-contrasena",
}: ForgotPasswordFormProps) {
  const emailRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [submitted, setSubmitted] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextError = getEmailError(email);
    setError(nextError);

    if (nextError) {
      emailRef.current?.focus();
      return;
    }

    setSubmitted(true);
  }

  if (submitted) {
    return (
      <div className="space-y-5">
        <Alert variant="success" title="Revisá tu correo">
          Si existe una cuenta con ese correo, vas a recibir un enlace para restablecer tu
          contraseña.
        </Alert>
        <p className="text-sm leading-6 text-muted">
          Vista previa del siguiente paso:{" "}
          <TextLink href={resetHref}>establecer nueva contraseña</TextLink>.
        </p>
        <Button variant="secondary" size="lg" fullWidth onClick={() => setSubmitted(false)}>
          Usar otro correo
        </Button>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-5">
      <Field id="email" label="Correo electrónico" error={error}>
        <Input
          ref={emailRef}
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="nombre@correo.com"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (error) setError(undefined);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "email-error" : undefined}
        />
      </Field>

      <Button type="submit" size="lg" fullWidth>
        Enviar enlace de recuperación
      </Button>
    </form>
  );
}
