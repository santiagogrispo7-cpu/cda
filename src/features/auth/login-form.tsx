"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { GoogleIcon } from "@/components/icons/google-icon";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { TextLink } from "@/components/ui/text-link";
import { iniciarSesion } from "./sesion-actions";
import {
  extractFieldErrors,
  loginSchema,
  type Acceso,
  type LoginField,
  type LoginFieldErrors,
} from "./validation";

type Feedback = {
  variant: "error" | "info" | "success";
  title?: string;
  message: string;
};

export type LoginFormProps = {
  acceso?: Acceso;
  forgotPasswordHref?: string;
  showGoogle?: boolean;
};

export function LoginForm({
  acceso = "socio",
  forgotPasswordHref = "/recuperar-contrasena",
  showGoogle = true,
}: LoginFormProps) {
  const router = useRouter();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<LoginFieldErrors>({});
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function focusFirstError(fieldErrors: LoginFieldErrors) {
    if (fieldErrors.email) {
      emailRef.current?.focus();
      return;
    }

    if (fieldErrors.password) {
      passwordRef.current?.focus();
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setFeedback(null);
    const parsed = loginSchema.safeParse({ email, password });

    if (!parsed.success) {
      const fieldErrors = extractFieldErrors<LoginField>(parsed.error);
      setErrors(fieldErrors);
      focusFirstError(fieldErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const result = await iniciarSesion(parsed.data, acceso);

      if (result.ok) {
        if (result.redirectTo) {
          router.push(result.redirectTo);
          return;
        }

        setFeedback({
          variant: "success",
          title: "Sesión iniciada",
          message: result.message ?? "Sesión iniciada.",
        });
        return;
      }

      if (result.fieldErrors) {
        setErrors(result.fieldErrors);
        focusFirstError(result.fieldErrors);
      }

      setFeedback({ variant: "error", message: result.message });
    } catch {
      setFeedback({
        variant: "error",
        message: "No pudimos iniciar sesión. Intentá nuevamente en unos minutos.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleGoogle() {
    setFeedback({
      variant: "info",
      title: "Google no disponible",
      message: "El inicio de sesión con Google todavía no está disponible.",
    });
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-5" aria-busy={isSubmitting}>
      <Field id="email" label="Correo electrónico" error={errors.email}>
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
            if (errors.email) setErrors((previous) => ({ ...previous, email: undefined }));
            if (feedback?.variant === "error") setFeedback(null);
          }}
          disabled={isSubmitting}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? "email-error" : undefined}
        />
      </Field>

      <Field
        id="password"
        label="Contraseña"
        error={errors.password}
        action={
          <TextLink href={forgotPasswordHref} className="text-sm">
            ¿Olvidaste tu contraseña?
          </TextLink>
        }
      >
        <PasswordInput
          ref={passwordRef}
          id="password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (errors.password) setErrors((previous) => ({ ...previous, password: undefined }));
            if (feedback?.variant === "error") setFeedback(null);
          }}
          disabled={isSubmitting}
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? "password-error" : undefined}
        />
      </Field>

      {feedback ? (
        <Alert variant={feedback.variant} title={feedback.title}>
          {feedback.message}
        </Alert>
      ) : null}

      <Button type="submit" size="lg" fullWidth disabled={isSubmitting}>
        {isSubmitting ? "Ingresando..." : "Iniciar sesión"}
      </Button>

      {showGoogle ? (
        <>
          <div aria-hidden="true" className="flex items-center gap-3">
            <span className="h-px flex-1 bg-line" />
            <span className="text-xs font-medium text-muted">o</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          <Button
            type="button"
            variant="secondary"
            size="lg"
            fullWidth
            onClick={handleGoogle}
            disabled={isSubmitting}
          >
            <GoogleIcon className="size-5" />
            Continuar con Google
          </Button>
        </>
      ) : null}
    </form>
  );
}
