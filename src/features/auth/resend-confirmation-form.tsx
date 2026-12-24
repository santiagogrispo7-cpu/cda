"use client";

import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { reenviarConfirmacion } from "./reenvio-confirmacion-actions";
import {
  extractFieldErrors,
  reenvioConfirmacionSchema,
  type ReenvioConfirmacionField,
} from "./validation";

export function ResendConfirmationForm() {
  const emailRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setFeedback(null);
    const parsed = reenvioConfirmacionSchema.safeParse({ email });

    if (!parsed.success) {
      const fieldErrors = extractFieldErrors<ReenvioConfirmacionField>(parsed.error);
      setError(fieldErrors.email ?? "Revisá el correo electrónico ingresado.");
      emailRef.current?.focus();
      return;
    }

    setError(undefined);
    setIsSubmitting(true);

    try {
      const result = await reenviarConfirmacion(parsed.data);

      if (result.ok) {
        setSuccessMessage(result.message);
        return;
      }

      if (result.fieldErrors?.email) {
        setError(result.fieldErrors.email);
        emailRef.current?.focus();
      }

      setFeedback(result.message);
    } catch {
      setFeedback(
        "No pudimos reenviar el correo de confirmación. Intentá nuevamente en unos minutos.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (successMessage) {
    return (
      <div className="space-y-5">
        <Alert variant="success" title="Revisá tu correo">
          {successMessage}
        </Alert>
        <Button
          variant="secondary"
          size="lg"
          fullWidth
          onClick={() => {
            setSuccessMessage(null);
            setFeedback(null);
          }}
        >
          Usar otro correo
        </Button>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-5" aria-busy={isSubmitting}>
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
            if (feedback) setFeedback(null);
          }}
          disabled={isSubmitting}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "email-error" : undefined}
        />
      </Field>

      {feedback ? <Alert variant="error">{feedback}</Alert> : null}

      <Button type="submit" size="lg" fullWidth disabled={isSubmitting}>
        {isSubmitting ? "Enviando..." : "Reenviar enlace de confirmación"}
      </Button>
    </form>
  );
}
