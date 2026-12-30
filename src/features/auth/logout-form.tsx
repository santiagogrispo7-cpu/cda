import { Button, type ButtonSize } from "@/components/ui/button";
import { cerrarSesionAction } from "./sesion-actions";

export type LogoutFormProps = {
  destino?: "/login" | "/admin/login";
  variant?: "ghost" | "secondary" | "danger";
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
};

export function LogoutForm({
  destino = "/login",
  variant = "ghost",
  size = "md",
  fullWidth = false,
  className,
}: LogoutFormProps) {
  return (
    <form action={cerrarSesionAction} className={className}>
      <input type="hidden" name="destino" value={destino === "/admin/login" ? "admin" : "socio"} />
      <Button type="submit" variant={variant} size={size} fullWidth={fullWidth}>
        Cerrar sesión
      </Button>
    </form>
  );
}
