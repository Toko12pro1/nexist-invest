"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { LOCALES, LOCALE_NAMES, LOCALE_SHORT, type Locale } from "@/i18n/config";
import { useLanguage } from "@/i18n/LanguageProvider";

type Tone = "light" | "dark";

const MENU_WIDTH = 192;
const ITEM_HEIGHT = 44;
const GAP = 8;
/** Root classes that decide the theme (globals.css); copied onto the portalled menu. */
const SCOPE_CLASSES: string[] = ["theme-light", "theme-public", "theme-app"];

type Placement = { style: CSSProperties; scopeClass: string };

/**
 * Compact language menu. `tone="dark"` suits dark surfaces such as the closing band.
 * The list is portalled to <body> with fixed coordinates so drawers and `overflow-hidden`
 * parents never clip it, and it flips up/left to stay fully on screen on phones.
 */
export default function LanguageSwitcher({ tone = "light", className = "" }: { tone?: Tone; className?: string }) {
  const { locale, setLocale, t } = useLanguage();
  const [placement, setPlacement] = useState<Placement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLUListElement | null>(null);
  const open = placement !== null;

  function computePlacement(): Placement | null {
    const button = buttonRef.current;
    if (!button) return null;
    const rect = button.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const menuHeight = LOCALES.length * ITEM_HEIGHT + 2 * GAP;
    const left = Math.min(Math.max(GAP, rect.right - MENU_WIDTH), vw - MENU_WIDTH - GAP);
    const spaceBelow = vh - rect.bottom - GAP;
    const spaceAbove = rect.top - GAP;
    const openUp = spaceBelow < menuHeight && spaceAbove > spaceBelow;
    const maxHeight = Math.max(ITEM_HEIGHT * 2, (openUp ? spaceAbove : spaceBelow) - GAP);
    // Copy the theme scope classes (public pages, logged-in app, light-only admin) so the
    // portalled menu follows the page's light or dark palette.
    const scope = containerRef.current?.closest(".theme-public, .theme-app, .theme-light");
    const scopeClass = scope
      ? SCOPE_CLASSES.filter((name: string) => scope.classList.contains(name)).join(" ")
      : "";
    const style: CSSProperties = {
      position: "fixed",
      left,
      width: MENU_WIDTH,
      maxHeight,
      background: "transparent",
      ...(openUp ? { bottom: vh - rect.top + GAP } : { top: rect.bottom + GAP }),
    };
    return { style, scopeClass };
  }

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!containerRef.current?.contains(target) && !menuRef.current?.contains(target)) setPlacement(null);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setPlacement(null);
        buttonRef.current?.focus();
      }
    }
    // A fixed menu would drift away from its button, so close it instead.
    function close() {
      setPlacement(null);
    }
    function onScroll(event: Event) {
      if (!menuRef.current?.contains(event.target as Node)) setPlacement(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  const trigger =
    tone === "dark"
      ? "border-white/25 bg-white/10 text-white hover:bg-white/15"
      : "border-metal-200 bg-white text-metal-700 hover:border-metal-300 hover:text-metal-900";

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setPlacement(open ? null : computePlacement())}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t("common.language.change")}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/20 ${trigger}`}
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9 9 0 100-18 9 9 0 000 18zm0 0c2.5-2.4 3.75-5.4 3.75-9S14.5 5.4 12 3m0 18c-2.5-2.4-3.75-5.4-3.75-9S9.5 5.4 12 3M3.6 9h16.8M3.6 15h16.8" />
        </svg>
        {LOCALE_SHORT[locale]}
      </button>

      {placement &&
        createPortal(
          <div className={`${placement.scopeClass} z-70`} style={placement.style}>
            <ul
              ref={menuRef}
              role="listbox"
              aria-label={t("common.language.label")}
              style={{ maxHeight: placement.style.maxHeight }}
              className="nx-popover overflow-y-auto overscroll-contain rounded-xl border border-metal-200 bg-white py-1 shadow-[0_12px_32px_-12px_rgba(27,33,40,0.3)]"
            >
              {LOCALES.map((code: Locale) => (
                <li key={code}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={code === locale}
                    onClick={() => {
                      setLocale(code);
                      setPlacement(null);
                    }}
                    className={`flex min-h-11 w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm transition-colors cursor-pointer hover:bg-metal-50 ${
                      code === locale ? "font-semibold text-emerald-800" : "text-metal-700"
                    }`}
                  >
                    {LOCALE_NAMES[code]}
                    {code === locale && (
                      <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                      </svg>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>,
          document.body
        )}
    </div>
  );
}
