import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Club Deportivo Alsina",
    template: "%s | Club Deportivo Alsina",
  },
  description:
    "Plataforma de gestión institucional del Club Deportivo Alsina: socios, cuotas, pagos e informes.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es-AR">
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
