"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { cn, formatMoney } from "@/lib/utils";
import { formatPhone } from "@/lib/phone";
import NexisLogo from "@/components/brand/NexisLogo";
import { prefersReducedMotion, useIsoLayoutEffect } from "@/components/motion/env";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import ThemeToggle from "@/components/ThemeToggle";
import AnnouncementTicker from "@/components/announcements/AnnouncementTicker";
import { useT } from "@/i18n/LanguageProvider";
import {
  AMBASSADOR_HOME,
  CUSTOMER_INVITE,
  ambassadorMayVisit,
  clearRoleHint,
  isAmbassadorRoute,
  readRoleHint,
  writeRoleHint,
} from "@/components/referral/roles";

type SidebarUser = { email?: string; phone?: string | null; full_name?: string; role?: string };

const PHONE_EMAIL_DOMAIN = "@phone.nexisinvest.app";

/** Phone number for display; falls back to email (or recovers the number from an internal phone-login email). */
function contactLine(user: SidebarUser): string {
  if (user.phone) return formatPhone(user.phone);
  const email = user.email || "";
  if (email.endsWith(PHONE_EMAIL_DOMAIN)) return formatPhone("+" + email.slice(0, -PHONE_EMAIL_DOMAIN.length));
  return email;
}

const navItems = [
  { href: "/dashboard", labelKey: "common.nav.dashboard", icon: "grid" },
  { href: "/machines", labelKey: "common.nav.machines", icon: "cpu" },
  { href: "/markets", labelKey: "common.nav.markets", icon: "chart" },
  { href: "/deposit", labelKey: "common.nav.deposit", icon: "plus-circle" },
  { href: "/withdraw", labelKey: "common.nav.withdraw", icon: "arrow-down" },
  { href: "/wallet", labelKey: "common.nav.wallet", icon: "wallet" },
  { href: "/videos", labelKey: "common.nav.videos", icon: "play" },
  { href: "/tasks", labelKey: "common.nav.tasks", icon: "check-square" },
  { href: CUSTOMER_INVITE, labelKey: "referral.nav.invite", icon: "gift" },
  { href: "/casino", labelKey: "common.nav.casino", icon: "dice" },
  { href: "/profile", labelKey: "common.nav.profile", icon: "user" },
];

/** The four pinned destinations in the phone bottom tab bar; everything else sits behind "More". */
const tabBarItems = [
  { href: "/dashboard", labelKey: "app.nav.tabHome", icon: "grid" },
  { href: "/machines", labelKey: "common.nav.machines", icon: "cpu" },
  { href: "/deposit", labelKey: "common.nav.deposit", icon: "plus-circle" },
  { href: "/wallet", labelKey: "common.nav.wallet", icon: "wallet" },
];

/** Ambassadors don't invest or play: their app is their income tracker, wallet, withdrawals and profile. */
const ambassadorNavItems = [
  { href: AMBASSADOR_HOME, labelKey: "referral.nav.ambassador", icon: "badge" },
  { href: "/wallet", labelKey: "common.nav.wallet", icon: "wallet" },
  { href: "/withdraw", labelKey: "common.nav.withdraw", icon: "arrow-down" },
  { href: "/profile", labelKey: "common.nav.profile", icon: "user" },
];

const ambassadorTabBarItems = [
  { href: AMBASSADOR_HOME, labelKey: "app.nav.tabHome", icon: "badge" },
  { href: "/wallet", labelKey: "common.nav.wallet", icon: "wallet" },
  { href: "/withdraw", labelKey: "common.nav.withdraw", icon: "arrow-down" },
  { href: "/profile", labelKey: "common.nav.profile", icon: "user" },
];

function NavIcon({ name, className }: { name: string; className?: string }) {
  const c = className || "w-5 h-5";
  const props = { className: c, fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", strokeWidth: 1.5 };
  switch (name) {
    case "grid": return <svg {...props}><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" /></svg>;
    case "plus-circle": return <svg {...props}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>;
    case "cpu": return <svg {...props}><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 3v1.5M4.5 8.25H3m18 0h-1.5M4.5 12H3m18 0h-1.5m-15 3.75H3m18 0h-1.5M8.25 19.5V21M12 3v1.5m0 15V21m3.75-18v1.5m0 15V21m-9-1.5h10.5a2.25 2.25 0 002.25-2.25V6.75a2.25 2.25 0 00-2.25-2.25H6.75A2.25 2.25 0 004.5 6.75v10.5a2.25 2.25 0 002.25 2.25z" /></svg>;
    case "chart": return <svg {...props}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941" /></svg>;
    case "dice": return <svg {...props}><path strokeLinecap="round" strokeLinejoin="round" d="M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" /></svg>;
    case "play": return <svg {...props}><path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z" /></svg>;
    case "check-square": return <svg {...props}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>;
    case "arrow-down": return <svg {...props}><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" /></svg>;
    case "wallet": return <svg {...props}><path strokeLinecap="round" strokeLinejoin="round" d="M21 12a2.25 2.25 0 00-2.25-2.25H15a3 3 0 110-6h5.25A2.25 2.25 0 0121 6v6zm0 0v6a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 18V6a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 6m-19.5 6h19.5m-16.5 0h.008v.008H4.5V12z" /></svg>;
    case "user": return <svg {...props}><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" /></svg>;
    case "menu": return <svg {...props}><path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" /></svg>;
    case "gift": return <svg {...props}><path strokeLinecap="round" strokeLinejoin="round" d="M21 11.25v8.25a1.5 1.5 0 01-1.5 1.5H5.25a1.5 1.5 0 01-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 109.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1114.625 7.5H12m0 0V21m-8.625-9.75h18c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125h-18c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" /></svg>;
    case "badge": return <svg {...props}><path strokeLinecap="round" strokeLinejoin="round" d="M16.5 18.75h-9m9 0a3 3 0 013 3h-15a3 3 0 013-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497m5.007 0a7.454 7.454 0 01-.982-3.172M9.497 14.25a7.454 7.454 0 00.981-3.172M5.25 4.236c-.982.143-1.954.317-2.916.52A6.003 6.003 0 007.73 9.728M5.25 4.236V4.5c0 2.108.966 3.99 2.48 5.228M5.25 4.236V2.721C7.456 2.41 9.71 2.25 12 2.25c2.291 0 4.545.16 6.75.47v1.516M7.73 9.728a6.726 6.726 0 002.748 1.35m8.272-6.842V4.5c0 2.108-.966 3.99-2.48 5.228m2.48-5.492a46.32 46.32 0 012.916.52 6.003 6.003 0 01-5.395 4.972m0 0a6.726 6.726 0 01-2.749 1.35m0 0a6.772 6.772 0 01-3.044 0" /></svg>;
    case "shield": return <svg {...props}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" /></svg>;
    default: return <svg {...props}><circle cx="12" cy="12" r="8" /></svg>;
  }
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [user, setUser] = useState<SidebarUser | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  // Last role seen on this device for this user: applied until the profile read returns.
  const [roleHint, setRoleHint] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const lastPathname = useRef(pathname);
  const userIdRef = useRef<string | null>(null);

  const role = user?.role ?? roleHint;
  const isAmbassador = role === "ambassador";
  const homeHref = isAmbassador ? AMBASSADOR_HOME : "/dashboard";
  const sideItems = isAmbassador ? ambassadorNavItems : navItems;
  const tabItems = isAmbassador ? ambassadorTabBarItems : tabBarItems;
  const tabHrefs = tabItems.map((item: { href: string }) => item.href);
  // Ambassadors only keep their home, wallet, withdrawals and profile; everyone else
  // has no ambassador home. Such a page is not shown while the redirect below runs.
  // Admins run the platform from /admin: they neither invest, deposit nor play.
  const redirectTo =
    role === null
      ? null
      : role === "admin"
        ? "/admin"
        : isAmbassador
        ? ambassadorMayVisit(pathname)
          ? null
          : AMBASSADOR_HOME
        : user?.role !== undefined && isAmbassadorRoute(pathname)
          ? CUSTOMER_INVITE
          : null;

  useEffect(() => {
    if (redirectTo) router.replace(redirectTo);
  }, [redirectTo, router]);

  // On route change the new page settles in (fade + 8px rise, 320 ms). Runs before paint so
  // the new page never flashes in first; skipped on first load and with reduced motion.
  // The Web Animations API leaves nothing behind once finished and never remounts the page.
  useIsoLayoutEffect(() => {
    if (lastPathname.current === pathname) return;
    lastPathname.current = pathname;
    const el = contentRef.current;
    if (!el || typeof el.animate !== "function" || prefersReducedMotion()) return;
    el.animate(
      [
        { opacity: 0, transform: "translateY(8px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
    );
  }, [pathname]);

  useEffect(() => {
    const supabase = createClient();
    // The session is read locally (no network), so the role hint applies before first data.
    supabase.auth.getSession().then(({ data }) => {
      const id = data.session?.user.id;
      if (id) setRoleHint(readRoleHint(id));
    });
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        const userId = data.user.id;
        userIdRef.current = userId;
        setUser({
          email: data.user.email,
          phone: data.user.user_metadata?.phone,
          full_name: data.user.user_metadata?.full_name,
        });
        supabase
          .from("profiles")
          .select("role, phone, full_name")
          .eq("id", data.user.id)
          .single()
          .then(({ data: profile }) => {
            if (profile) {
              writeRoleHint(userId, profile.role);
              setUser((prev: SidebarUser | null) =>
                prev
                  ? {
                      ...prev,
                      role: profile.role,
                      phone: profile.phone || prev.phone,
                      full_name: profile.full_name || prev.full_name,
                    }
                  : prev
              );
            }
          });
        supabase
          .from("wallets")
          .select("balance_cents")
          .eq("user_id", data.user.id)
          .single()
          .then(({ data: wallet }) => {
            if (wallet) setBalance(wallet.balance_cents);
            else setBalance(0);
          });
      }
    });
  }, []);

  // The balance chip is a shortcut, not the wallet page: a cheap re-fetch on every
  // navigation keeps it close to current after a deposit, withdrawal or purchase
  // without a realtime subscription.
  useEffect(() => {
    const userId = userIdRef.current;
    if (!userId) return;
    const supabase = createClient();
    supabase
      .from("wallets")
      .select("balance_cents")
      .eq("user_id", userId)
      .single()
      .then(({ data: wallet }) => {
        if (wallet) setBalance(wallet.balance_cents);
      });
  }, [pathname]);

  async function handleLogout() {
    const supabase = createClient();
    clearRoleHint();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    // theme-light: the app's light skin. theme-app: opts the app into dark mode too
    // (html[data-theme="dark"], globals.css); the admin panel has no theme-app and stays light.
    <div className="theme-light theme-app min-h-screen flex">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="nx-scrim fixed inset-0 bg-metal-900/40 backdrop-blur-[2px] z-40 lg:hidden animate-nx-fade"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={cn(
        "fixed top-0 left-0 z-50 h-full w-64 bg-white border-r border-metal-100 flex flex-col transition-transform duration-300 ease-out-quint lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen lg:z-auto shrink-0",
        sidebarOpen ? "translate-x-0 shadow-xl shadow-metal-900/10" : "-translate-x-full"
      )}>
        <div className="h-16 flex items-center justify-between px-5 border-b border-metal-100 shrink-0">
          <Link href={homeHref} onClick={() => setSidebarOpen(false)} className="flex items-center" aria-label={t("app.nav.home")}>
            <NexisLogo tone="graphite" showInvest={false} className="w-28" />
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-2 -mr-2 rounded-lg text-metal-500 hover:text-metal-900 hover:bg-metal-50"
            aria-label={t("app.nav.closeMenu")}
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-5 px-3 space-y-0.5">
          <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-metal-500">{t("app.nav.menu")}</div>
          {sideItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group relative flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition duration-200 ease-out active:scale-[0.99] active:duration-75",
                  active
                    ? "bg-emerald-50 text-emerald-800"
                    : "text-metal-600 hover:bg-metal-50 hover:text-metal-900"
                )}
              >
                {active && (
                  <span aria-hidden="true" className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-emerald-600 origin-center animate-nx-indicator" />
                )}
                <NavIcon
                  name={item.icon}
                  className={cn(
                    "w-5 h-5 shrink-0 transition duration-200 ease-out",
                    active ? "text-emerald-700" : "text-metal-400 group-hover:text-metal-600 group-hover:translate-x-0.5"
                  )}
                />
                {t(item.labelKey)}
              </Link>
            );
          })}
        </nav>

        {user?.role === "admin" && (
          <div className="px-3 pb-3">
            <Link
              href="/admin"
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-amber-800 bg-amber-50/70 hover:bg-amber-50 border border-amber-200 transition-colors"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              {t("common.nav.adminPanel")}
            </Link>
          </div>
        )}

        <div className="border-t border-metal-100 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-9 h-9 shrink-0 rounded-full bg-metal-100 ring-1 ring-metal-200 flex items-center justify-center text-sm font-semibold text-metal-700">
              {user?.full_name?.[0]?.toUpperCase() || "?"}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium text-metal-900 truncate">{user?.full_name || t(isAmbassador ? "referral.nav.ambassadorRole" : "app.nav.investor")}</div>
              <div className="text-xs text-metal-500 truncate tabular-nums">{user ? contactLine(user) : ""}</div>
            </div>
          </div>
          {/* Display preferences side by side; on phones this footer is the drawer's, so both
              stay one tap behind "More" without crowding the header. */}
          <div className="flex items-center gap-2">
            <LanguageSwitcher className="shrink-0" />
            <ThemeToggle />
          </div>
          <button
            onClick={handleLogout}
            className="mt-2 w-full min-h-10 flex items-center gap-2 text-left text-sm font-medium text-metal-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors px-2 py-1.5"
          >
            <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
            </svg>
            <span className="truncate">{t("common.action.signOut")}</span>
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile header */}
        <header className="lg:hidden sticky top-0 z-30 h-14 flex items-center justify-between px-4 border-b border-metal-100 bg-white/95 backdrop-blur shrink-0">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 -ml-2 rounded-lg text-metal-600 hover:text-metal-900 hover:bg-metal-50"
            aria-label={t("app.nav.openMenu")}
          >
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
            </svg>
          </button>
          <Link href={homeHref} className="flex items-center" aria-label={t("app.nav.home")}>
            <NexisLogo tone="graphite" showInvest={false} className="w-24" />
          </Link>
          <Link
            href="/wallet"
            aria-label={t("app.wallet.currentBalance")}
            className="shrink-0 max-w-[38vw] truncate rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold tabular-nums text-emerald-800 ring-1 ring-emerald-600/10 transition-colors hover:bg-emerald-100 active:scale-[0.97]"
          >
            {balance === null ? (
              <span aria-hidden="true" className="nx-skeleton inline-block h-3 w-12 rounded-full bg-emerald-100 align-middle" />
            ) : (
              formatMoney(balance)
            )}
          </Link>
        </header>
        <AnnouncementTicker />

        <main className="flex-1 px-4 pt-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 sm:pb-[calc(6rem+env(safe-area-inset-bottom))] lg:px-10 lg:pt-10 lg:pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
          <div ref={contentRef} className="mx-auto w-full max-w-6xl">
            {/* A page this account doesn't use (e.g. the investor dashboard for an
                ambassador) is never shown: a quiet placeholder holds its place while
                the redirect above runs. */}
            {redirectTo ? (
              <div role="status" aria-busy="true" className="flex h-48 items-center justify-center">
                <span className="sr-only">{t("common.status.loading")}</span>
                <span aria-hidden="true" className="h-7 w-7 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
              </div>
            ) : (
              children
            )}
          </div>
        </main>
      </div>

      {/* Phone bottom tab bar: the five destinations an investor reaches for most.
          Everything else (markets, videos, tasks, invite, casino, profile) lives behind "More",
          which opens the same drawer as the sidebar. Ambassadors get their own four
          (home, wallet, withdraw, profile). Hidden at lg, where the sidebar is always visible. */}
      <nav
        aria-label={t("app.nav.menu")}
        className="lg:hidden fixed inset-x-0 bottom-0 z-30 border-t border-metal-100 bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5">
          {tabItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium leading-none transition-colors duration-150 active:scale-95",
                  active ? "text-emerald-700" : "text-metal-500 hover:text-metal-800"
                )}
              >
                <NavIcon name={item.icon} className={cn("w-5 h-5", active ? "text-emerald-700" : "text-metal-400")} />
                <span className="truncate px-1">{t(item.labelKey)}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-haspopup="true"
            aria-expanded={sidebarOpen}
            className={cn(
              "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium leading-none transition-colors duration-150 active:scale-95",
              sidebarOpen || !tabHrefs.includes(pathname) ? "text-emerald-700" : "text-metal-500 hover:text-metal-800"
            )}
          >
            <NavIcon name="menu" className={cn("w-5 h-5", sidebarOpen || !tabHrefs.includes(pathname) ? "text-emerald-700" : "text-metal-400")} />
            <span className="truncate px-1">{t("app.nav.tabMore")}</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
