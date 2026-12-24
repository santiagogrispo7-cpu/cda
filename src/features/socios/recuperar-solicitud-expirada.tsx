"use client";

import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { recuperarSolicitudExpiradaAction } from "./recuperacion-solicitud-actions";

type Feedback = { ok: boolean; message: string };

export function RecuperarSolicitudExpirada() {
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setFeedback(null);
    setIsSubmitting(true);

    try {
      const result = await recuperarSolicitudExpiradaAction();
      if (result) {
        setFeedback(result);
      }
    } catch {
      setFeedback({
        ok: false,
        message: "No pudimos recuperar la solicitud. Intentá nuevamente en unos minutos.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-3">
      <form onSubmit={handleSubmit}>
        <Button type="submit" size="lg" fullWidth disabled={isSubmitting}>
          {isSubmitting ? "Recuperando..." : "Recuperar solicitud"}
        </Button>
      </form>

      {feedback && !feedback.ok ? <Alert variant="error">{feedback.message}</Alert> : null}
      {feedback?.ok ? <Alert variant="success">{feedback.message}</Alert> : null}
    </div>
  );
}
