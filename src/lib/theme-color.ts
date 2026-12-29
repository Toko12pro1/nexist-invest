import type { Viewport } from "next";

/** Browser UI colour (mobile address bar, installed-app title bar). Matches the page
 *  background of each theme in globals.css (#F7F8FA light, --nx-page dark). */
export const THEME_COLOR = { light: "#F7F8FA", dark: "#0E1217" } as const;

/** Public pages (landing, sign-in, sign-up, legal, markets) follow the visitor's light or
 *  dark system setting before any script runs; ThemeToggle then follows an explicit choice.
 *  The root layout's default is light (admin panel, light only). The logged-in app is a
 *  client layout that cannot export a viewport: its sidebar ThemeToggle sets the colour
 *  for the theme shown as soon as it hydrates. */
export const PUBLIC_VIEWPORT: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
  ],
};
