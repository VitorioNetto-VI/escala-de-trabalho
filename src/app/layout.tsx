import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Time em Campo",
  description: "Escalas de trabalho organizadas para gestores.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
