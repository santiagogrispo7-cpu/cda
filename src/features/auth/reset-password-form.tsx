"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { TextLink } from "@/components/ui/text-link";
import { restablecerContrasena } from "./recuperacion-actions";
import {
  extractFieldErrors,
  resetPasswordSchema,
  type ResetPasswordField,
  type ResetPasswordFieldErrors,
} from "./validation";

export type ResetPasswordFormProps = {
  forgotPasswordHref?: string;
};

export function ResetPasswordForm({
  forgotPasswordHref = "/recuperar-contrasena",
}: ResetPasswordFormProps) {
  const router = useRouter();
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<ResetPasswordFieldErrors>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function focusFirstError(fieldErrors: ResetPasswordFieldErrors) {
    if (fieldErrors.password) {
      passwordRef.current?.focus();
      return;
    }

    if (fieldErrors.confirmPassword) {
      confirmPasswordRef.current?.focus();
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setFeedback(null);
    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });

    if (!parsed.success) {
      const fieldErrors = extractFieldErrors<ResetPasswordField>(parsed.error);
      setErrors(fieldErrors);
      focusFirstError(fieldErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const result = await restablecerContrasena(parsed.data);

      if (result.ok) {
        router.replace(result.redirectTo);
        return;
      }

      if (result.fieldErrors) {
        setErrors(result.fieldErrors);
        focusFirstError(result.fieldErrors);
      }

      setFeedback(result.message);
    } catch {
      setFeedback("No pudimos actualizar tu contraseña. Intentá nuevamente en unos minutos.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-5" aria-busy={isSubmitting}>
      <Field
        id="password"
        label="Contraseña nueva"
        error={errors.password}
        hint="Al menos 8 caracteres, con mayúscula, minúscula y número."
      >
        <PasswordInput
          ref={passwordRef}
          id="password"
          name="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (errors.password) setErrors((previous) => ({ ...previous, password: undefined }));
            if (feedback) setFeedback(null);
          }}
          disabled={isSubmitting}
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? "password-error" : "password-hint"}
        />
      </Field>

      <Field id="confirmPassword" label="Confirmar contraseña nueva" error={errors.confirmPassword}>
        <PasswordInput
          ref={confirmPasswordRef}
          id="confirmPassword"
          name="confirmPassword"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(event) => {
            setConfirmPassword(event.target.value);
            if (errors.confirmPassword) {
              setErrors((previous) => ({ ...previous, confirmPassword: undefined }));
            }
            if (feedback) setFeedback(null);
          }}
          disabled={isSubmitting}
          aria-invalid={errors.confirmPassword ? true : undefined}
          aria-describedby={errors.confirmPassword ? "confirmPassword-error" : undefined}
        />
      </Field>

      {feedback ? (
        <div className="space-y-3">
          <Alert variant="error">{feedback}</Alert>
          <p className="text-sm leading-6 text-muted">
            Si el enlace no funciona,{" "}
            <TextLink href={forgotPasswordHref}>solicitá uno nuevo</TextLink>.
          </p>
        </div>
      ) : null}

      <Button type="submit" size="lg" fullWidth disabled={isSubmitting}>
        {isSubmitting ? "Guardando..." : "Guardar contraseña"}
      </Button>
    </form>
  );
}
