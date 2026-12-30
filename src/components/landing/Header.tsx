"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import NexisLogo from "@/components/brand/NexisLogo";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import ThemeToggle from "@/components/ThemeToggle";
import { useT } from "@/i18n/LanguageProvider";
import { Icon } from "./icons";
import NewYearRibbon from "./NewYearRibbon";

/* Section links start with "/" so they also work from other public pages such as /markets;
   on the home page they stay same-document jumps (no reload). */
const NAV_LINKS = [
  { href: "/#how-it-works", key: "common.nav.howItWorks" },
  { href: "/#machines", key: "common.nav.machines" },
  { href: "/#renewable-energy", key: "common.nav.renewableEnergy" },
  { href: "/markets", key: "common.nav.markets" },
  { href: "/#faq", key: "common.nav.faq" },
];

type NavLink = (typeof NAV_LINKS)[number];

const focusRing =
  "rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/50 focus-visible:ring-offset-2 focus-visible:ring-offset-white";

/* A hairline that draws in under the hovered or focused link (transform only). */
const navUnderline =
  "relative after:pointer-events-none after:absolute after:inset-x-0 after:-bottom-1.5 after:h-px after:origin-left after:scale-x-0 after:bg-emerald-600 after:transition-transform after:duration-300 after:ease-out-quint hover:after:scale-x-100 focus-visible:after:scale-x-100";

export default function Header() {
  const t = useT();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  /* The public pages are statically cached, so the session is read in the browser
     after hydration: a signed-in customer gets a way back to the app instead of
     "Sign in / Open an account". Null until known, so nothing flickers.
     The Supabase client is deliberately not imported here: it would add ~70 kB to
     every public page, including the landing page most visitors arrive on. Its
     auth cookie is readable (the browser client reads it the same way), and an
     expired one only shows the wrong button: /dashboard sends them to sign in. */
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    try {
      setSignedIn(
        document.cookie.split("; ").some((c: string) => c.startsWith("sb-") && c.includes("-auth-token"))
      );
    } catch {
      setSignedIn(false);
    }
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onResize = () => {
      if (window.innerWidth >= 1024) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  const solid = scrolled || open;

  return (
    <>
    {/* Seasonal (New Year 2027): scrolls away above the sticky header. Remove this line after the season. */}
    <NewYearRibbon />
    <header
      className={`sticky top-0 z-50 border-b transition-[background-color,border-color,box-shadow] duration-300 ease-out ${
        solid
          ? "border-metal-100 bg-white/85 shadow-[0_8px_24px_-18px_rgba(27,33,40,0.35)] backdrop-blur-xl"
          : "border-transparent bg-transparent"
      }`}
    >
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
        <Link href="/" className={`shrink-0 ${focusRing}`} aria-label={t("landing.header.homeAria")}>
          <NexisLogo showInvest={false} className="w-[104px] sm:w-[116px]" />
        </Link>

        <nav aria-label={t("landing.header.navMain")} className="hidden lg:block">
          <ul className="flex items-center gap-8 text-sm font-medium text-metal-600">
            {NAV_LINKS.map((link: NavLink) => (
              <li key={link.href}>
                <a href={link.href} className={`transition-colors duration-200 hover:text-metal-900 ${navUnderline} ${focusRing}`}>
                  {t(link.key)}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          <LanguageSwitcher className="hidden sm:block" />
          <div className="hidden sm:flex">
            <ThemeToggle />
          </div>
          {signedIn ? (
            <Link href="/dashboard" className="l-btn-primary px-4 py-2 text-sm">
              {t("common.nav.dashboard")}
            </Link>
          ) : (
            <>
              <Link href="/login" className="l-btn-ghost hidden px-4 py-2 text-sm sm:inline-flex">
                {t("common.action.signIn")}
              </Link>
              <Link href="/register" className="l-btn-primary px-4 py-2 text-sm">
                {t("common.action.openAccount")}
              </Link>
            </>
          )}
          <button
            type="button"
            className={`-mr-1 inline-flex h-10 w-10 items-center justify-center text-metal-800 hover:bg-metal-100 lg:hidden ${focusRing}`}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((value: boolean) => !value)}
          >
            <span className="sr-only">{open ? t("landing.header.closeMenu") : t("landing.header.openMenu")}</span>
            <Icon name={open ? "close" : "menu"} className="h-6 w-6" />
          </button>
        </div>
      </div>

      <div id="mobile-menu" hidden={!open} className="animate-nx-drop border-t border-metal-100 bg-white lg:hidden">
        <nav aria-label={t("landing.header.navMobile")} className="mx-auto max-w-7xl px-4 pb-6 pt-2 sm:px-6">
          <ul className="divide-y divide-metal-100">
            {NAV_LINKS.map((link: NavLink) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className={`flex items-center justify-between py-4 text-base font-medium text-metal-800 ${focusRing}`}
                >
                  {t(link.key)}
                  <Icon name="arrowRight" className="h-4 w-4 text-metal-400" />
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-4 grid gap-3 sm:hidden">
            <Link
              href={signedIn ? "/dashboard" : "/login"}
              className="l-btn-ghost w-full"
              onClick={() => setOpen(false)}
            >
              {signedIn ? t("common.nav.dashboard") : t("common.action.signIn")}
            </Link>
            <div className="flex items-center gap-3">
              <LanguageSwitcher />
              <ThemeToggle />
            </div>
          </div>
        </nav>
      </div>
    </header>
    </>
  );
}
