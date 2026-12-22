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
import { getEmailError, getRequiredError } from "./validation";

type FieldErrors = {
  email?: string;
  password?: string;
};

export type LoginFormProps = {
  forgotPasswordHref?: string;
  showGoogle?: boolean;
  redirectTo?: string;
};

export function LoginForm({
  forgotPasswordHref = "/recuperar-contrasena",
  showGoogle = true,
  redirectTo,
}: LoginFormProps) {
  const router = useRouter();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);

    const nextErrors: FieldErrors = {
      email: getEmailError(email),
      password: getRequiredError(password, "Ingresá tu contraseña."),
    };

    setErrors(nextErrors);

    if (nextErrors.email) {
      emailRef.current?.focus();
      return;
    }

    if (nextErrors.password) {
      passwordRef.current?.focus();
      return;
    }

    if (redirectTo) {
      router.push(redirectTo);
      return;
    }

    setStatus("La autenticación todavía no está disponible. Esta pantalla es solo visual.");
  }

  function handleGoogle() {
    setStatus("El inicio de sesión con Google todavía no está disponible.");
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-5">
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
          }}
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
          }}
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? "password-error" : undefined}
        />
      </Field>

      {status ? (
        <Alert variant="info" title="Autenticación no conectada">
          {status}
        </Alert>
      ) : null}

      <Button type="submit" size="lg" fullWidth>
        Iniciar sesión
      </Button>

      {showGoogle ? (
        <>
          <div aria-hidden="true" className="flex items-center gap-3">
            <span className="h-px flex-1 bg-line" />
            <span className="text-xs font-medium text-muted">o</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          <Button type="button" variant="secondary" size="lg" fullWidth onClick={handleGoogle}>
            <GoogleIcon className="size-5" />
            Continuar con Google
          </Button>
        </>
      ) : null}
    </form>
  );
}
