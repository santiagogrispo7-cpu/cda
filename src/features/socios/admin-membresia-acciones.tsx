"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { extractFieldErrors } from "@/lib/validation/field-errors";
import type { EstadoMembresia } from "@/types/socios";
import { estadosMembresiaDisponibles } from "./admin-socios";
import { cambiarEstadoMembresiaAction } from "./membresia-actions";
import {
  cambiarEstadoMembresiaSchema,
  type CambiarEstadoMembresiaField,
} from "./membresia-schema";

type Feedback = { ok: boolean; message: string };

const ETIQUETAS_ACCION: Readonly<Record<EstadoMembresia, string>> = Object.freeze({
  activa: "Activar membresía",
  inactiva: "Inactivar membresía",
  baja: "Dar de baja",
});

const ETIQUETAS_CONFIRMACION: Readonly<Record<EstadoMembresia, string>> = Object.freeze({
  activa: "Confirmar activación",
  inactiva: "Confirmar inactivación",
  baja: "Confirmar baja",
});

function labelMotivo(estado: EstadoMembresia): string {
  if (estado === "activa") return "Motivo de activación (opcional)";
  if (estado === "inactiva") return "Motivo de inactivación (obligatorio)";
  return "Motivo de baja (obligatorio)";
}

function labelConfirmacion(estado: EstadoMembresia): string {
  if (estado === "inactiva") return "Confirmo que quiero inactivar esta membresía";
  return "Confirmo que quiero dar de baja esta membresía";
}

export function AdminMembresiaAcciones({
  socioId,
  estadoActual,
}: {
  socioId: string;
  estadoActual: EstadoMembresia | null;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const checkboxRef = useRef<HTMLInputElement>(null);
  const focusTargetRef = useRef<"motivo" | "confirmado" | null>(null);
  const [objetivo, setObjetivo] = useState<EstadoMembresia | null>(null);
  const [motivo, setMotivo] = useState("");
  const [confirmado, setConfirmado] = useState(false);
  const [errorMotivo, setErrorMotivo] = useState<string | undefined>();
  const [errorConfirmacion, setErrorConfirmacion] = useState<string | undefined>();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const acciones = estadosMembresiaDisponibles(estadoActual);

  useEffect(() => {
    if (objetivo) inputRef.current?.focus();
  }, [objetivo]);

  useEffect(() => {
    if (isSubmitting || !objetivo) return;
    const target = focusTargetRef.current;
    if (!target) return;
    focusTargetRef.current = null;
    if (target === "motivo") inputRef.current?.focus();
    else checkboxRef.current?.focus();
  }, [isSubmitting, objetivo]);

  if (!estadoActual || acciones.length === 0) return null;

  function elegirAccion(estado: EstadoMembresia) {
    focusTargetRef.current = null;
    setObjetivo(estado);
    setMotivo("");
    setConfirmado(false);
    setErrorMotivo(undefined);
    setErrorConfirmacion(undefined);
    setFeedback(null);
  }

  function cancelar() {
    if (isSubmitting) return;
    focusTargetRef.current = null;
    setObjetivo(null);
    setMotivo("");
    setConfirmado(false);
    setErrorMotivo(undefined);
    setErrorConfirmacion(undefined);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || !objetivo) return;

    setFeedback(null);
    const parsed = cambiarEstadoMembresiaSchema.safeParse({
      socioId,
      estado: objetivo,
      motivo,
      confirmado,
    });

    if (!parsed.success) {
      const fieldErrors = extractFieldErrors<CambiarEstadoMembresiaField>(parsed.error);
      setErrorMotivo(fieldErrors.motivo);
      setErrorConfirmacion(fieldErrors.confirmado);
      if (fieldErrors.motivo) inputRef.current?.focus();
      else if (fieldErrors.confirmado) checkboxRef.current?.focus();
      return;
    }

    setErrorMotivo(undefined);
    setErrorConfirmacion(undefined);
    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.set("socioId", parsed.data.socioId);
      formData.set("estado", parsed.data.estado);
      formData.set("motivo", parsed.data.motivo);
      formData.set("confirmado", parsed.data.confirmado ? "true" : "false");

      const result = await cambiarEstadoMembresiaAction(null, formData);

      if (result?.ok) {
        focusTargetRef.current = null;
        setFeedback({ ok: true, message: result.message });
        setObjetivo(null);
        setMotivo("");
        setConfirmado(false);
        router.refresh();
        return;
      }

      if (result) {
        setErrorMotivo(result.fieldErrors?.motivo);
        setErrorConfirmacion(result.fieldErrors?.confirmado);
        setFeedback({ ok: false, message: result.message });
        focusTargetRef.current = result.fieldErrors?.motivo
          ? "motivo"
          : result.fieldErrors?.confirmado
            ? "confirmado"
            : null;
      }
    } catch {
      setFeedback({
        ok: false,
        message: "No pudimos actualizar la membresía. Intentá nuevamente en unos minutos.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-3">
      {feedback?.ok ? <Alert variant="success">{feedback.message}</Alert> : null}
      {feedback && !feedback.ok ? <Alert variant="error">{feedback.message}</Alert> : null}

      {objetivo === null ? (
        <div className="flex flex-wrap gap-2">
          {acciones.map((estado) => (
            <Button
              key={estado}
              type="button"
              size="md"
              variant={
                estado === "activa" ? "primary" : estado === "baja" ? "danger" : "secondary"
              }
              onClick={() => elegirAccion(estado)}
            >
              {ETIQUETAS_ACCION[estado]}
            </Button>
          ))}
        </div>
      ) : (
        <form
          noValidate
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-line bg-background/60 p-4"
          aria-busy={isSubmitting}
        >
          <p className="text-sm font-medium text-ink">
            Confirmar cambio a membresía {objetivo === "baja" ? "de baja" : objetivo}
          </p>

          <Field
            id={`motivo-membresia-${socioId}`}
            label={labelMotivo(objetivo)}
            error={errorMotivo}
          >
            <Input
              ref={inputRef}
              id={`motivo-membresia-${socioId}`}
              name="motivo"
              type="text"
              maxLength={300}
              placeholder={
                objetivo === "activa"
                  ? "Ej.: regularización de la situación"
                  : "Ej.: decisión de la comisión directiva"
              }
              value={motivo}
              onChange={(event) => {
                setMotivo(event.target.value);
                if (errorMotivo) setErrorMotivo(undefined);
                if (feedback && !feedback.ok) setFeedback(null);
              }}
              disabled={isSubmitting}
              aria-invalid={errorMotivo ? true : undefined}
              aria-describedby={
                errorMotivo ? `motivo-membresia-${socioId}-error` : undefined
              }
            />
          </Field>

          {objetivo !== "activa" ? (
            <div className="space-y-1.5">
              <label
                htmlFor={`confirmar-membresia-${socioId}`}
                className="flex min-h-11 cursor-pointer items-start gap-2.5 py-2.5 text-sm leading-5 text-ink"
              >
                <Checkbox
                  ref={checkboxRef}
                  id={`confirmar-membresia-${socioId}`}
                  name="confirmado"
                  checked={confirmado}
                  onChange={(event) => {
                    setConfirmado(event.target.checked);
                    if (errorConfirmacion) setErrorConfirmacion(undefined);
                    if (feedback && !feedback.ok) setFeedback(null);
                  }}
                  disabled={isSubmitting}
                  aria-invalid={errorConfirmacion ? true : undefined}
                  aria-describedby={
                    errorConfirmacion
                      ? `confirmar-membresia-${socioId}-error`
                      : undefined
                  }
                />
                <span>{labelConfirmacion(objetivo)}</span>
              </label>
              {errorConfirmacion ? (
                <p
                  id={`confirmar-membresia-${socioId}-error`}
                  role="alert"
                  className="text-sm font-medium text-brand-700"
                >
                  {errorConfirmacion}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" size="md" disabled={isSubmitting}>
              {isSubmitting ? "Guardando..." : ETIQUETAS_CONFIRMACION[objetivo]}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={cancelar}
              disabled={isSubmitting}
            >
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
