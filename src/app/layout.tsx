import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Cinzel, IBM_Plex_Sans } from "next/font/google";
import { LanguageProvider } from "@/i18n/LanguageProvider";
import { THEME_COLOR } from "@/lib/theme-color";
import "./globals.css";

const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
  display: "swap",
});

const cinzel = Cinzel({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-cinzel",
  display: "swap",
});

// Absolute base for Open Graph URLs. Set NEXT_PUBLIC_SITE_URL once a custom domain exists;
// until then Vercel's production URL is used.
const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000");

// French first: server-rendered HTML (what search engines and link previews read) is French.
// Machines span several sectors, with renewable energy as the flagship. Never promise returns here.
const TITLE = "Nexis Invest — Votre argent, bien géré et bien investi";
const DESCRIPTION =
  "Investissez en FCFA dans des machines : des participations dans des sociétés d’énergies renouvelables, mais aussi d’agriculture, d’immobilier et de minage de bitcoin. Dépôts par Mobile Money.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: "%s · Nexis Invest" },
  description: DESCRIPTION,
  applicationName: "Nexis Invest",
  other: { google: "notranslate" },
  openGraph: {
    type: "website",
    siteName: "Nexis Invest",
    locale: "fr_FR",
    alternateLocale: ["en_US", "es_ES", "de_DE", "it_IT"],
    title: TITLE,
    description: DESCRIPTION,
    // Our own artwork (logo + tagline), so link previews need no photo attribution.
    images: [
      {
        url: "/images/og-nexis.png",
        width: 1200,
        height: 630,
        alt: "Nexis Invest — Votre argent, bien géré et bien investi",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/images/og-nexis.png"],
  },
};

// Light by default (the admin panel is light only). Public pages export PUBLIC_VIEWPORT,
// which adds the dark value for visitors whose system is dark; in the logged-in app the
// sidebar ThemeToggle sets the colour of the theme shown once it hydrates.
export const viewport: Viewport = {
  themeColor: THEME_COLOR.light,
  // Lets content run under the iPhone notch/home-indicator safe areas so
  // `env(safe-area-inset-*)` padding (app shell, admin shell) has a non-zero value.
  viewportFit: "cover",
};

/* Runs in <head> before first paint, so the page never flashes the wrong theme.
   Choice: localStorage "nexis.theme" = "light" | "dark" | "system" (default), resolved
   to <html data-theme="light|dark">. A ?theme=light|dark|system link saves that choice.
   Dark styles only apply inside .theme-public (landing, auth, legal, markets) and
   .theme-app (the logged-in app); the admin panel stays light. */
const THEME_SCRIPT = `(function(){var d=document.documentElement;try{var k="nexis.theme",m=/[?&]theme=(light|dark|system)\\b/.exec(location.search),p=m?m[1]:localStorage.getItem(k);if(m){try{localStorage.setItem(k,p)}catch(e){}}if(p!=="light"&&p!=="dark"){p=window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}d.setAttribute("data-theme",p)}catch(e){d.setAttribute("data-theme","light")}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // lang is set to the chosen locale on the client by LanguageProvider.
    // translate="no": the site ships its own five languages. Browser auto-translate
    // (Chrome/Google Translate) rewrites text nodes behind React's back, which garbles
    // the copy and stops the language switcher from updating the page.
    // suppressHydrationWarning: data-theme is set by THEME_SCRIPT before React hydrates.
    <html
      lang="fr"
      translate="no"
      className={`notranslate ${plex.variable} ${cinzel.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <LanguageProvider>{children}</LanguageProvider>
      </body>
    </html>
  );
}
