import type { Metadata } from "next";
import "./globals.css";
import { APP_NAME, APP_TITLE } from "@/lib/brand";

export const metadata: Metadata = {
  title: APP_TITLE,
  description: "Tu maquinaria, tus gastos y tu mantenimiento, bajo control.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="antialiased">{children}</body>
    </html>
  );
}
