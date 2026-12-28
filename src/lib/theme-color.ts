import type { Viewport } from "next";

/** Browser UI colour (mobile address bar, installed-app title bar). Matches the page
 *  background of each theme in globals.css (#F7F8FA light, --nx-page dark). */
export const THEME_COLOR = { light: "#F7F8FA", dark: "#0E1217" } as const;

/** Public pages (landing, sign-in, sign-up, legal, markets) follow the visitor's light or
 *  dark system setting before any script runs; ThemeToggle then follows an explicit choice.
 *  The logged-in app and the admin panel stay light (root layout). */
export const PUBLIC_VIEWPORT: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
  ],
};
