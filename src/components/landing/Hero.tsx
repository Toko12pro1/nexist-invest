"use client";

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import NexisLogo from "@/components/brand/NexisLogo";
import SplitWords from "@/components/motion/SplitWords";
import { useT } from "@/i18n/LanguageProvider";
import { formatMoney } from "@/lib/utils";
import { Icon } from "./icons";
import styles from "./landing.module.css";

const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

/* Entrance sequence (ms). Pure CSS keyframes, so it plays before hydration and always
   ends visible. The logo intro runs 0–1600; the copy starts while the logo settles,
   the headline word by word, then sub-copy, actions, and finally the illustration. */
const SEQ = {
  eyebrow: 550,
  title: 650,
  lede: 950,
  actions: 1050,
  badges: 1150,
  figure: 1100,
  cardPayout: 1400,
  cardMachine: 1550,
};

export default function Hero() {
  const t = useT();

  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden">
      {/* A soft silver light from above, echoing the logo's metal. */}
      <div
        aria-hidden="true"
        className="nx-hero-light pointer-events-none absolute inset-x-0 top-0 -z-10 h-[720px] bg-[radial-gradient(ellipse_70%_60%_at_50%_0%,#FFFFFF_0%,rgba(255,255,255,0.6)_45%,rgba(247,248,250,0)_100%)]"
      />

      <div className="mx-auto max-w-7xl px-4 pb-20 pt-8 sm:px-6 sm:pb-28 sm:pt-14 lg:px-8">
        <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
          <NexisLogo animate tone="graphite" className="w-[min(560px,90vw)]" />

          <p className="l-eyebrow mt-10 animate-nx-rise sm:mt-12" style={delay(SEQ.eyebrow)}>
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
            {t("landing.hero.eyebrow")}
          </p>

          <h1
            id="hero-title"
            className="mt-5 text-4xl font-semibold tracking-tight text-balance text-metal-900 sm:text-5xl lg:text-6xl lg:leading-[1.05]"
          >
            <SplitWords text={t("landing.hero.title")} startMs={SEQ.title} stepMs={30} />
          </h1>

          <p
            className="mt-6 max-w-2xl animate-nx-rise text-base leading-relaxed text-pretty text-metal-600 sm:text-lg"
            style={delay(SEQ.lede)}
          >
            {t("landing.hero.lede")}
          </p>

          <div className="mt-9 flex w-full animate-nx-rise flex-col gap-3 sm:w-auto sm:flex-row" style={delay(SEQ.actions)}>
            <Link href="/register" className="l-btn-primary group">
              {t("common.action.openAccount")}
              <Icon name="arrowRight" className="h-4 w-4 transition-transform duration-300 ease-out-quint group-hover:translate-x-0.5" />
            </Link>
            <a href="#how-it-works" className="l-btn-ghost">
              {t("landing.hero.seeHow")}
            </a>
          </div>

          <p
            className="mt-7 flex animate-nx-rise flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-metal-600"
            style={delay(SEQ.badges)}
          >
            <span>{t("landing.hero.badgeDeposits")}</span>
            <span className="text-metal-300" aria-hidden="true">·</span>
            <span>{t("landing.hero.badgePaid")}</span>
            <span className="text-metal-300" aria-hidden="true">·</span>
            <span>{t("landing.hero.badgeLedger")}</span>
          </p>
        </div>

        <figure className="mx-auto mt-14 max-w-6xl animate-nx-rise sm:mt-20" style={delay(SEQ.figure)}>
          <div className="relative">
            <div className="relative aspect-[4/3] overflow-hidden rounded-[24px] bg-linear-to-br from-metal-200 via-metal-100 to-metal-50 shadow-[0_40px_80px_-40px_rgba(27,33,40,0.45)] ring-1 ring-metal-900/5 sm:aspect-[16/9] sm:rounded-[32px] lg:aspect-[21/9]">
              <Image
                src="/images/hero-solar.jpg"
                alt={t("landing.hero.imageAlt")}
                fill
                priority
                sizes="(min-width: 1280px) 1152px, (min-width: 640px) calc(100vw - 48px), calc(100vw - 32px)"
                className="object-cover"
              />
              <div aria-hidden="true" className="nx-ink absolute inset-0 bg-linear-to-t from-metal-900/35 via-transparent to-transparent" />
            </div>

            {/* Illustrative product cards (aria-hidden: decorative, not real account data). */}
            <div
              aria-hidden="true"
              className="absolute bottom-3 left-3 animate-nx-rise sm:-left-4 sm:bottom-10 lg:-left-10"
              style={delay(SEQ.cardPayout)}
            >
              <div className="l-card w-[220px] animate-nx-float p-4 sm:w-[264px] sm:p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/15">
                    <Icon name="payout" className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 text-left">
                    <p className="text-xs font-medium text-metal-500">{t("landing.hero.card.payoutCredited")}</p>
                    <p className="text-lg font-semibold tabular-nums tracking-tight text-emerald-700">
                      +{formatMoney(375000)}
                    </p>
                    <p className="text-xs tabular-nums text-metal-500">
                      {t("landing.hero.card.onInvested", { amount: formatMoney(50000000) })}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-metal-100 pt-3 text-xs text-metal-500">
                  <span>{t("landing.hero.card.machineCycle", { cycle: 3 })}</span>
                  <span className="inline-flex items-center gap-1 text-metal-600">
                    <Icon name="ledger" className="h-3.5 w-3.5" />
                    {t("landing.hero.card.onLedger")}
                  </span>
                </div>
              </div>
            </div>

            <div
              aria-hidden="true"
              className="absolute right-3 top-3 hidden animate-nx-rise sm:-right-4 sm:top-10 sm:block lg:-right-10"
              style={delay(SEQ.cardMachine)}
            >
              <div className="l-card w-[250px] animate-nx-float-slow p-5 text-left">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-metal-900">{t("landing.hero.card.windMachine")}</p>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="absolute inline-flex h-full w-full animate-nx-pulse-ring rounded-full bg-emerald-500" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-600" />
                    </span>
                    {t("landing.hero.card.active")}
                  </span>
                </div>
                <div className="mt-4 flex items-baseline justify-between text-xs text-metal-500">
                  <span>{t("landing.hero.card.termProgress")}</span>
                  <span className="tabular-nums text-metal-700">
                    {t("landing.hero.card.cycleOf", { current: 3, total: 12 })}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-metal-100">
                  <div className={`h-full w-1/4 rounded-full bg-emerald-600 ${styles.progressFill}`} />
                </div>
                <p className="mt-3 text-xs text-metal-500">{t("landing.hero.card.nextPayout", { days: 12 })}</p>
              </div>
            </div>
          </div>

          <figcaption className="mt-4 text-right text-xs text-metal-500">{t("landing.hero.figcaption")}</figcaption>
        </figure>
      </div>
    </section>
  );
}
