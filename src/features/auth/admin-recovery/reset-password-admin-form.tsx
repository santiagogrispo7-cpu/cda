"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { TextLink } from "@/components/ui/text-link";
import { restablecerContrasenaAdmin } from "./actions";
import {
  MENSAJE_ENLACE_ADMIN_INVALIDO,
  MENSAJE_ERROR_RESTABLECER_ADMIN,
} from "./messages";
import {
  extractFieldErrors,
  restablecerContrasenaAdminSchema,
  type PasswordAdminFieldErrors,
  type RestablecerContrasenaAdminField,
} from "./validation";

export type ResetPasswordAdminFormProps = {
  token: string;
};

const RECOVERY_HREF = "/recuperar-contrasena?acceso=admin";

export function ResetPasswordAdminForm({ token }: ResetPasswordAdminFormProps) {
  const router = useRouter();
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<PasswordAdminFieldErrors>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function focusFirstError(fieldErrors: PasswordAdminFieldErrors) {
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
    const parsed = restablecerContrasenaAdminSchema.safeParse({
      token,
      password,
      confirmPassword,
    });

    if (!parsed.success) {
      const fieldErrors = extractFieldErrors<RestablecerContrasenaAdminField>(parsed.error);

      if (fieldErrors.token) {
        setErrors({});
        setFeedback(MENSAJE_ENLACE_ADMIN_INVALIDO);
        return;
      }

      const passwordFieldErrors: PasswordAdminFieldErrors = {};
      if (fieldErrors.password) {
        passwordFieldErrors.password = fieldErrors.password;
      }
      if (fieldErrors.confirmPassword) {
        passwordFieldErrors.confirmPassword = fieldErrors.confirmPassword;
      }

      setErrors(passwordFieldErrors);
      focusFirstError(passwordFieldErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const result = await restablecerContrasenaAdmin({
        token: parsed.data.token,
        password: parsed.data.password,
        confirmPassword: parsed.data.confirmPassword,
      });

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
      setFeedback(MENSAJE_ERROR_RESTABLECER_ADMIN);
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
            Si el enlace no funciona, <TextLink href={RECOVERY_HREF}>solicitá uno nuevo</TextLink>.
          </p>
        </div>
      ) : null}

      <Button type="submit" size="lg" fullWidth disabled={isSubmitting}>
        {isSubmitting ? "Guardando..." : "Guardar contraseña"}
      </Button>
    </form>
  );
}
