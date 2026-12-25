"use client";

import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";

const STEPS = ["closing", "change", "bitcoin", "agriculture", "energy", "calm"];

export default function ReadingGuide() {
  const t = useT();
  return (
    <section id="guide" aria-labelledby="guide-title" className="scroll-mt-24">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <Reveal className="max-w-2xl">
          <p className="l-eyebrow">{t("markets.guide.eyebrow")}</p>
          <h2 id="guide-title" className="mt-3 text-2xl font-semibold tracking-tight text-metal-900 text-balance sm:text-3xl">
            {t("markets.guide.title")}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-metal-600 sm:text-base">{t("markets.guide.intro")}</p>
        </Reveal>

        <ol className="mt-10 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((step: string, i: number) => (
            <Reveal as="li" key={step} delay={(i % 3) * 90} className="relative border-t border-metal-200 pt-5">
              <span className="absolute -top-px left-0 h-px w-12 bg-emerald-600" aria-hidden="true" />
              <p className="flex items-baseline gap-3">
                <span className="font-display text-2xl font-semibold text-metal-400 tabular-nums" aria-hidden="true">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="sr-only">{t("markets.guide.stepLabel", { n: i + 1 })}</span>
                <span className="text-base font-semibold text-metal-900">{t(`markets.guide.steps.${step}.title`)}</span>
              </p>
              <p className="mt-3 text-sm leading-relaxed text-metal-600">{t(`markets.guide.steps.${step}.text`)}</p>
            </Reveal>
          ))}
        </ol>

        <Reveal className="mt-12">
          <aside
            aria-labelledby="disclaimer-title"
            className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 sm:p-6"
          >
            <div className="flex gap-4">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" aria-hidden="true">
                <path d="M12 9v4m0 3.5h.01M10.3 3.9 2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <div>
                <h3 id="disclaimer-title" className="text-sm font-semibold text-amber-900">
                  {t("markets.guide.disclaimer.title")}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-amber-900/90">{t("markets.guide.disclaimer.text")}</p>
              </div>
            </div>
          </aside>
        </Reveal>
      </div>
    </section>
  );
}
