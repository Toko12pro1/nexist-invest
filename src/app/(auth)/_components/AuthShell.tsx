"use client";

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import NexisLogo from "@/components/brand/NexisLogo";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { useT } from "@/i18n/LanguageProvider";
import { formatMoney } from "@/lib/utils";

type AuthShellProps = {
  children: ReactNode;
  /** Short line shown over the photo on large screens. */
  visualHeadline: string;
};

/** Split-screen frame for the sign-in and sign-up pages: form on the left, photo + app preview on the right. */
export default function AuthShell({ children, visualHeadline }: AuthShellProps) {
  const t = useT();

  return (
    <div className="theme-light flex min-h-screen">
      {/* Form side */}
      <div className="flex min-w-0 flex-1 flex-col px-5 py-6 sm:px-10 sm:py-8">
        <header className="flex items-center justify-between gap-3">
          <Link
            href="/"
            aria-label={t("auth.shell.homeAria")}
            className="inline-block rounded-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/25"
          >
            <NexisLogo tone="graphite" className="w-32 sm:w-36" />
          </Link>
          <LanguageSwitcher />
        </header>

        <main className="mx-auto flex w-full max-w-[26rem] flex-1 flex-col justify-center py-10">
          {children}
        </main>

        <footer className="mx-auto w-full max-w-[26rem] text-xs leading-relaxed text-metal-500">
          {t("auth.shell.footerRisk")}
        </footer>
      </div>

      {/* Visual side (large screens only) */}
      <aside className="hidden p-4 lg:flex lg:w-[46%] xl:w-1/2" aria-hidden="true">
        <div className="relative flex-1 overflow-hidden rounded-[28px] bg-gradient-to-br from-metal-300 via-metal-500 to-metal-800">
          <Image
            src="/images/people-phone.jpg"
            alt=""
            fill
            sizes="(min-width: 1280px) 50vw, 46vw"
            className="object-cover"
          />
          {/* Soft metal wash so the cards and text read cleanly on any photo */}
          <div className="absolute inset-0 bg-metal-700/15 mix-blend-multiply" />
          <div className="absolute inset-0 bg-gradient-to-b from-metal-900/25 via-transparent to-metal-900/85" />

          <span className="absolute right-6 top-6 rounded-full border border-white/30 bg-white/15 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.14em] text-white backdrop-blur-md">
            {t("auth.shell.appPreview")}
          </span>

          {/* Payout notification (illustration) */}
          <div className="absolute left-8 top-[12%] w-[19.5rem] animate-nx-float xl:left-12">
            <div className="l-card flex items-center gap-3 p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/15">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 4.5l-15 15m0 0h11.25M4.5 19.5V8.25" />
                </svg>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-metal-900">{t("auth.shell.card.payoutTitle")}</span>
                  <span className="text-[11px] text-metal-400">09:00</span>
                </div>
                <div className="mt-0.5 flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate text-xs text-metal-500">{t("auth.shell.card.payoutDetail", { cycle: 3 })}</span>
                  <span className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-emerald-700">+{formatMoney(375000)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Machine card (illustration) */}
          <div className="absolute right-8 top-[40%] w-[18rem] animate-nx-float-slow xl:right-12" style={{ animationDelay: "-4s" }}>
            <div className="l-card p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-600/15">
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" />
                  </svg>
                  {t("auth.shell.card.machineKind")}
                </span>
                <span className="text-[11px] font-medium text-metal-400">{t("common.status.active")}</span>
              </div>
              <div className="mt-3 text-sm font-semibold text-metal-900">{t("auth.shell.card.machineName")}</div>
              <dl className="mt-2 space-y-1 text-xs">
                <div className="flex justify-between">
                  <dt className="text-metal-500">{t("auth.shell.card.invested")}</dt>
                  <dd className="whitespace-nowrap font-medium tabular-nums text-metal-800">{formatMoney(50000000)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-metal-500">{t("auth.shell.card.perCycle")}</dt>
                  <dd className="font-medium text-metal-800">{t("auth.shell.card.perCycleValue")}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-metal-500">{t("auth.shell.card.term")}</dt>
                  <dd className="font-medium text-metal-800">{t("auth.shell.card.termValue", { current: 3, total: 12 })}</dd>
                </div>
              </dl>
              <div className="mt-3">
                <div className="h-1.5 overflow-hidden rounded-full bg-metal-100">
                  <div className="h-full w-3/5 rounded-full bg-emerald-600" />
                </div>
                <div className="mt-1.5 text-[11px] text-metal-500">
                  {t("auth.shell.card.progress", { day: 18, days: 30, remaining: 12 })}
                </div>
              </div>
            </div>
          </div>

          {/* Headline + trust line */}
          <div className="absolute inset-x-0 bottom-0 p-8 xl:p-12">
            <p className="max-w-md text-2xl font-semibold leading-snug tracking-tight text-white xl:text-[1.7rem]">
              {visualHeadline}
            </p>
            <p className="mt-4 text-sm text-white/80">
              {t("auth.shell.trustLine")}
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}
