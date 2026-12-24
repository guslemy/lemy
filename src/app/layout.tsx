import type { Metadata, Viewport } from "next";
import { PageTransition } from "@/components/page-transition";
import { HashScrollFix } from "@/components/hash-scroll-fix";
import { AddToHomeScreenPrompt } from "@/components/add-to-home-screen-prompt";
import { EnableNotificationsPrompt } from "@/components/enable-notifications-prompt";
import { CrashWatch } from "@/components/crash-watch";
import { Suspense } from "react";
import { Analytics } from "@vercel/analytics/next";
import { PendingEvents } from "@/components/pending-events";
import "./globals.css";

// Nota: las fuentes se cargan con <link> en vez de next/font/google —
// así el navegador las pide en tiempo real y no depende de que el proceso
// de build tenga salida a internet (nuestro sandbox de verificación no la
// tiene; Vercel sí, pero este método funciona en ambos casos sin diferencias).

export const metadata: Metadata = {
  title: {
    default: "Lemy — Encuentra a quien sí va a escucharte",
    template: "%s — Lemy",
  },
  description:
    "Directorio de psicoterapeutas verificados en México. Perfiles claros, en lenguaje humano, sin jerga clínica.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://lemy.mx"),
  openGraph: {
    siteName: "Lemy",
    type: "website",
    locale: "es_MX",
  },
  // Sin esto, Safari abre la app instalada con la barra de navegador
  // visible y el título genérico de la pestaña en vez del ícono/nombre de
  // Lemy en el multitarea — parte del mismo cambio que manifest.ts.
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Lemy",
  },
};

export const viewport: Viewport = {
  themeColor: "#21382b",
};

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Lemy",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://lemy.mx",
  description:
    "Directorio de psicoterapeutas verificados en México. Perfiles claros, en lenguaje humano, sin jerga clínica.",
  areaServed: {
    "@type": "Country",
    name: "México",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className="h-full antialiased scroll-smooth">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- la regla
            está pensada para pages/_document.js (Pages Router); en el App
            Router este <link> en el <head> de layout.tsx SÍ carga en todas
            las páginas, que es justo lo que queremos. Migrar a next/font
            es un cambio aparte, no una corrección de un bug real. */}
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,500;0,9..144,600;1,9..144,500&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-full flex flex-col bg-sage-white font-sans text-ink antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
        />
        <HashScrollFix />
        <Suspense fallback={null}>
          <CrashWatch />
        </Suspense>
        <PageTransition>{children}</PageTransition>
        <AddToHomeScreenPrompt />
        <EnableNotificationsPrompt />
        {/* Medición del embudo: solo en producción (no en previews ni en local). */}
        {process.env.VERCEL_ENV === "production" && <Analytics />}
        <Suspense fallback={null}>
          <PendingEvents />
        </Suspense>
      </body>
    </html>
  );
}
