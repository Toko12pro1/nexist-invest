"use client";

import type { CSSProperties } from "react";
import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";
import { Icon, type IconName } from "./icons";
import SectionHeading from "./SectionHeading";
import styles from "./landing.module.css";

type Step = { icon: IconName; key: string };

const STEPS: Step[] = [
  { icon: "wallet", key: "deposit" },
  { icon: "building", key: "choose" },
  { icon: "bolt", key: "fund" },
  { icon: "payout", key: "payout" },
  { icon: "withdraw", key: "term" },
];

const NUMERALS = ["I", "II", "III", "IV", "V"];

export default function MoneyFlow() {
  const t = useT();

  return (
    <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-20 py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          id="how-title"
          numeral="I"
          eyebrow={t("landing.flow.eyebrow")}
          align="center"
          title={t("landing.flow.title")}
          intro={t("landing.flow.intro")}
        />

        <div className="relative mx-auto mt-16 max-w-6xl sm:mt-20">
          {/* Desktop connector: a silver track; the emerald line draws once, left to right,
              reaching each step as it arrives (timing in landing.module.css). The box spans
              the node row so it scrolls into view at the same moment as the steps. */}
          <Reveal
            variant="fade"
            className="pointer-events-none absolute left-[10%] right-[10%] top-0 hidden h-14 lg:block"
          >
            <div aria-hidden="true" className="absolute inset-x-0 top-7 h-0.5 rounded-full bg-metal-200" />
            <div
              aria-hidden="true"
              className={`absolute inset-x-0 top-7 h-0.5 rounded-full bg-linear-to-r from-emerald-600/40 to-emerald-600 ${styles.flowLineX}`}
            />
          </Reveal>

          <ol className="relative grid lg:grid-cols-5">
            {STEPS.map((step: Step, i: number) => {
              const last = i === STEPS.length - 1;
              const payout = i === 3;
              return (
                <Reveal
                  as="li"
                  key={step.key}
                  className={`relative flex gap-5 lg:flex-col lg:items-center lg:gap-0 lg:px-4 lg:text-center ${
                    last ? "" : "pb-10 lg:pb-0"
                  } ${styles.flowStep}`}
                  style={{ "--step": i } as CSSProperties}
                >
                  {!last && (
                    <div aria-hidden="true" className="absolute bottom-0 left-7 top-14 w-0.5 -translate-x-1/2 lg:hidden">
                      <div className="absolute inset-0 rounded-full bg-metal-200" />
                      <div className={`absolute inset-0 rounded-full bg-emerald-600/70 ${styles.flowLineY}`} />
                    </div>
                  )}

                  <div className={`relative z-10 shrink-0 ${styles.flowNode}`}>
                    {payout && (
                      <span aria-hidden="true" className={`absolute inset-0 rounded-full bg-emerald-500/30 ${styles.flowHalo}`} />
                    )}
                    <span
                      className={`relative flex h-14 w-14 items-center justify-center rounded-full ring-1 ${
                        payout || last
                          ? "nx-glow bg-emerald-600 text-white ring-emerald-700 shadow-[0_10px_24px_-10px_rgba(4,120,87,0.6)]"
                          : "bg-white text-emerald-700 ring-metal-200 shadow-[0_6px_18px_-10px_rgba(27,33,40,0.35)]"
                      }`}
                    >
                      <Icon name={step.icon} className="h-6 w-6" />
                    </span>
                  </div>

                  <div className="min-w-0 pt-1 lg:mt-6 lg:pt-0">
                    <p className="font-display text-sm font-semibold text-metal-500">
                      <span className="sr-only">{t("landing.flow.stepLabel")}</span>
                      {NUMERALS[i]}
                    </p>
                    <h3 className="mt-1 text-lg font-semibold text-metal-900 text-balance">
                      {t(`landing.flow.steps.${step.key}.title`)}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-metal-600 text-pretty">
                      {t(`landing.flow.steps.${step.key}.text`)}
                    </p>
                  </div>
                </Reveal>
              );
            })}
          </ol>

          <Reveal className="mx-auto mt-14 max-w-2xl" delay={150}>
            <p className="flex items-start justify-center gap-3 rounded-2xl border border-metal-100 bg-white px-5 py-4 text-left text-sm leading-relaxed text-metal-600 sm:items-center">
              <Icon name="ledger" className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 sm:mt-0" />
              <span>
                <strong className="font-semibold text-metal-900">{t("landing.flow.ledgerNote.strong")}</strong>
                {t("landing.flow.ledgerNote.rest")}
              </span>
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
