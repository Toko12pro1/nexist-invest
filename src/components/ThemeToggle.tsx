"use client";

import { useEffect, useState } from "react";
import { useT } from "@/i18n/LanguageProvider";
import { THEME_COLOR } from "@/lib/theme-color";

/* Light / dark switch for the public pages and the logged-in app (sidebar footer, which is
   also the phone drawer). The inline script in the root layout applies the theme before
   first paint; this button only changes it afterwards.
   Stored choice: localStorage "nexis.theme" = "light" | "dark" | "system" (default). */

type Theme = "light" | "dark";
type Preference = Theme | "system";

export const THEME_STORAGE_KEY = "nexis.theme";

function readPreference(): Preference {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

function currentTheme(): Theme {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

/** Sets <html data-theme>, with a short colour crossfade (never on first load). */
function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (root.getAttribute("data-theme") === theme) return;
  root.classList.add("nx-theme-transition");
  root.setAttribute("data-theme", theme);
  window.setTimeout(() => root.classList.remove("nx-theme-transition"), 450);
}

/* Browser UI colour. The page's own theme-color tags (PUBLIC_VIEWPORT on public pages,
   light in the root layout) follow the system setting or stay light; while a toggle is
   mounted, one extra tag placed first in <head> follows the theme actually shown, so an
   explicit choice also recolours the address bar. Every public page and the whole
   logged-in app mount a toggle; it is removed when the last toggle unmounts, so the
   admin panel (light only, no toggle) falls back to the light colour. */
const THEME_COLOR_ATTR = "data-nx-theme-color";
let themeColorUsers = 0;

function syncThemeColor(theme: Theme) {
  let meta = document.head.querySelector<HTMLMetaElement>(`meta[${THEME_COLOR_ATTR}]`);
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.setAttribute(THEME_COLOR_ATTR, "");
    document.head.prepend(meta);
  }
  meta.content = THEME_COLOR[theme];
}

export default function ThemeToggle({ className = "" }: { className?: string }) {
  const t = useT();
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    setTheme(currentTheme());
    themeColorUsers += 1;
    syncThemeColor(currentTheme());

    // Keep every toggle on the page in sync with <html data-theme>, whoever changed it.
    const observer = new MutationObserver(() => {
      setTheme(currentTheme());
      syncThemeColor(currentTheme());
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    // While the stored choice is "system", follow the operating system live.
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = (event: MediaQueryListEvent) => {
      if (readPreference() === "system") applyTheme(event.matches ? "dark" : "light");
    };
    media.addEventListener("change", onSystemChange);

    // Another tab changed the choice.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const preference = readPreference();
      applyTheme(preference === "system" ? (media.matches ? "dark" : "light") : preference);
    };
    window.addEventListener("storage", onStorage);

    return () => {
      observer.disconnect();
      media.removeEventListener("change", onSystemChange);
      window.removeEventListener("storage", onStorage);
      themeColorUsers -= 1;
      if (themeColorUsers === 0) document.head.querySelector(`meta[${THEME_COLOR_ATTR}]`)?.remove();
    };
  }, []);

  const dark = theme === "dark";

  const toggle = () => {
    const next: Theme = currentTheme() === "dark" ? "light" : "dark";
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage blocked (private mode): the switch still works for this page view.
    }
    applyTheme(next);
    setTheme(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={t("common.theme.toggle")}
      aria-pressed={dark}
      title={dark ? t("common.theme.toLight") : t("common.theme.toDark")}
      className={`nx-theme-toggle relative inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-metal-200 bg-white text-metal-700 transition-colors duration-200 hover:border-metal-300 hover:text-metal-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/20 ${className}`}
    >
      {/* Both icons are drawn; CSS on html[data-theme] shows the right one before hydration
          and crossfades them (rotate + scale) on a switch. */}
      <svg className="nx-theme-icon nx-theme-icon-sun h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7} aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path strokeLinecap="round" d="M12 2.75v1.5M12 19.75v1.5M4.75 12h-1.5M20.75 12h-1.5M6.4 6.4 5.35 5.35M18.65 18.65 17.6 17.6M6.4 17.6l-1.05 1.05M18.65 5.35 17.6 6.4" />
      </svg>
      <svg className="nx-theme-icon nx-theme-icon-moon absolute h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 14.6A8.25 8.25 0 0 1 9.4 3.75a8.25 8.25 0 1 0 10.85 10.85Z" />
      </svg>
    </button>
  );
}
