import { Button } from "@/components/ui/button";
import { cerrarSesionAction } from "./sesion-actions";

export type LogoutFormProps = {
  destino?: "/login" | "/admin/login";
  variant?: "ghost" | "secondary";
  className?: string;
};

export function LogoutForm({
  destino = "/login",
  variant = "ghost",
  className,
}: LogoutFormProps) {
  return (
    <form action={cerrarSesionAction} className={className}>
      <input
        type="hidden"
        name="destino"
        value={destino === "/admin/login" ? "admin" : "socio"}
      />
      <Button type="submit" variant={variant} size="md">
        Cerrar sesión
      </Button>
    </form>
  );
}
