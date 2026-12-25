"use client";

import { useT } from "@/i18n/LanguageProvider";

export default function MarketsHero() {
  const t = useT();
  return (
    <section aria-labelledby="markets-title" className="border-b border-metal-100 bg-gradient-to-b from-metal-50 to-white">
      <div className="mx-auto max-w-7xl px-4 pb-10 pt-8 sm:px-6 sm:pb-14 sm:pt-14 lg:px-8">
        <p className="l-eyebrow animate-nx-rise">
          <span className="relative flex h-2 w-2" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-500 animate-nx-pulse-ring" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
          </span>
          {t("markets.hero.eyebrow")}
        </p>
        <h1
          id="markets-title"
          className="mt-4 max-w-3xl text-3xl font-semibold tracking-tight text-metal-900 text-balance animate-nx-rise [animation-delay:80ms] sm:text-5xl sm:leading-[1.08]"
        >
          {t("markets.hero.title")}
        </h1>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-metal-600 text-pretty animate-nx-rise [animation-delay:160ms] sm:text-lg">
          {t("markets.hero.intro")}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm animate-nx-fade [animation-delay:260ms]">
          <span className="text-metal-500">{t("markets.hero.refresh")}</span>
          <a
            href="#guide"
            className="inline-flex items-center gap-1.5 rounded font-medium text-emerald-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40"
          >
            {t("markets.hero.guideLink")}
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-4 w-4" aria-hidden="true">
              <path d="M10 4v12m0 0-5-5m5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </div>
      </div>
    </section>
  );
}
