"use client";

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";
import { bpsToPercent, formatMoney } from "@/lib/utils";
import { CATEGORIES, annualEstimate, type Category, type PublicMachine } from "./data";
import { Icon, type IconName } from "./icons";
import SectionHeading from "./SectionHeading";

const CARD_SIZES = "(min-width: 1280px) 300px, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw";

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** "every day" / "every 30 days", translated. */
function cycleText(t: Translate, days: number): string {
  return days === 1 ? t("landing.cycle.daily") : t("landing.cycle.every", { days });
}

/**
 * Category photo with its label. A category this build does not know yet (added in
 * the database later) gets a neutral panel instead of another category's photo.
 */
function CategoryPhoto({ category }: { category: Category | null }) {
  const t = useT();
  return (
    <div className="relative aspect-[16/10] overflow-hidden bg-linear-to-br from-metal-200 to-metal-100">
      {category ? (
        <>
          {/* Two layers so the entrance (transform, on the wrapper) and the hover zoom
              (scale, on the photo; Tailwind's hover only fires on hover-capable screens)
              never fight over one transition. */}
          <div className="reveal-media absolute inset-0">
            <Image
              src={`/images/machine-${category}.jpg`}
              alt={t(`landing.categories.${category}.alt`)}
              fill
              sizes={CARD_SIZES}
              className="object-cover transition-[scale] duration-700 ease-out-expo group-hover:scale-[1.05]"
            />
          </div>
          <span className="reveal-slide absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-metal-800 shadow-sm">
            <Icon name={category} className="h-4 w-4 text-emerald-700" />
            {t(`landing.categories.${category}.label`)}
          </span>
        </>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
          <Icon name="building" className="h-10 w-10 text-metal-400" />
        </div>
      )}
    </div>
  );
}

const MINING_STEPS = ["fund", "run", "earn"] as const;
type MiningStep = (typeof MINING_STEPS)[number];
const MINING_STEP_ICONS: Record<MiningStep, IconName> = { fund: "mining", run: "bolt", earn: "payout" };

/** Short "How a mining machine works" explainer, always shown with its risk line. */
function MiningExplainer() {
  const t = useT();
  return (
    <Reveal className="mt-16 lg:mt-20">
      <section aria-labelledby="mining-explainer-title" className="l-card p-6 sm:p-8 lg:p-10">
        <div className="max-w-2xl">
          <p className="l-eyebrow">
            <Icon name="mining" className="h-4 w-4" />
            {t("landing.machines.mining.eyebrow")}
          </p>
          <h3 id="mining-explainer-title" className="mt-3 text-2xl font-semibold tracking-tight text-metal-900">
            {t("landing.machines.mining.title")}
          </h3>
        </div>

        <ol className="mt-8 grid gap-6 md:grid-cols-3">
          {MINING_STEPS.map((step: MiningStep) => (
            <li key={step} className="flex gap-4 md:flex-col md:gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
                <Icon name={MINING_STEP_ICONS[step]} className="h-5 w-5" />
              </span>
              <div>
                <p className="font-semibold text-metal-900">{t(`landing.machines.mining.steps.${step}.title`)}</p>
                <p className="mt-1 text-sm leading-relaxed text-metal-600">{t(`landing.machines.mining.steps.${step}.text`)}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-8 rounded-xl bg-amber-50 p-4 ring-1 ring-amber-200 sm:flex sm:items-baseline sm:gap-3">
          <p className="shrink-0 text-sm font-semibold text-amber-900">{t("landing.machines.mining.riskTitle")}</p>
          <p className="mt-1 text-sm leading-relaxed text-amber-900 sm:mt-0">{t("landing.machines.mining.risk")}</p>
        </div>
        <p className="mt-4 text-sm text-metal-500">{t("landing.machines.mining.details")}</p>
      </section>
    </Reveal>
  );
}

function MachineCard({ machine }: { machine: PublicMachine }) {
  const t = useT();
  const term = machine.term_cycles;
  return (
    <article className="nx-lift group flex h-full flex-col overflow-hidden l-card transition-shadow duration-300 hover:shadow-[0_1px_2px_rgba(27,33,40,0.04),0_24px_48px_-20px_rgba(27,33,40,0.28)]">
      <CategoryPhoto category={machine.category} />

      <div className="flex flex-1 flex-col p-6">
        <h3 className="text-xl font-semibold tracking-tight text-metal-900">{machine.name}</h3>
        {machine.description && <p className="mt-2 text-sm leading-relaxed text-metal-600">{machine.description}</p>}

        <dl className="mt-5 flex items-baseline justify-between gap-4 border-t border-metal-100 pt-5">
          <dt className="text-sm text-metal-500">{t("landing.machines.price")}</dt>
          <dd className="text-lg font-semibold tabular-nums text-metal-900">{formatMoney(machine.price_cents)}</dd>
        </dl>

        <div className="reveal-item mt-4 rounded-xl bg-metal-50 p-4 ring-1 ring-metal-100" style={{ "--nx-i": 2 } as CSSProperties}>
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-2xl font-semibold tabular-nums tracking-tight text-emerald-700">
              {bpsToPercent(machine.rate_bps)}
            </span>
            <span className="text-sm font-medium text-metal-700">{cycleText(t, machine.period_days)}</span>
          </p>
          <p className="mt-1 text-xs text-metal-500">
            {t("landing.machines.annual", { rate: annualEstimate(machine.rate_bps, machine.period_days) })}
          </p>
          {term !== null && (
            <p className="mt-3 flex items-start gap-2 border-t border-metal-200/70 pt-3 text-sm text-metal-700">
              <Icon name="withdraw" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span>
                <span className="font-semibold text-metal-900">
                  {t(term === 1 ? "landing.cycle.one" : "landing.cycle.other", { count: term })}
                </span>{" "}
                {t("landing.machines.termCapital")}
              </span>
            </p>
          )}
        </div>

        <div className="mt-auto pt-6">
          <Link
            href="/register"
            className="group/cta l-btn-ink w-full"
            aria-label={t("landing.machines.chooseAria", { name: machine.name })}
          >
            {t("landing.machines.choose", { name: machine.name })}
            <Icon name="arrowRight" className="h-4 w-4 transition-transform duration-200 group-hover/cta:translate-x-0.5" />
          </Link>
          <p className="mt-2.5 text-center text-xs text-metal-500">
            {t("landing.machines.maxPerPerson", { count: machine.max_per_user })}
          </p>
        </div>
      </div>
    </article>
  );
}

function CategoryCard({ category }: { category: Category }) {
  const t = useT();
  return (
    <article className="group flex h-full flex-col overflow-hidden l-card">
      <CategoryPhoto category={category} />
      <div className="flex flex-1 flex-col p-6">
        <h3 className="text-xl font-semibold tracking-tight text-metal-900">
          {t(`landing.categories.${category}.companies`)}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-metal-600">{t(`landing.categories.${category}.blurb`)}</p>
      </div>
    </article>
  );
}

function gridColumns(count: number): string {
  if (count === 1) return "max-w-sm";
  if (count === 2) return "sm:grid-cols-2 max-w-3xl";
  if (count % 3 === 0) return "sm:grid-cols-2 lg:grid-cols-3";
  return "sm:grid-cols-2 xl:grid-cols-4";
}

export default function Machines({ machines }: { machines: PublicMachine[] }) {
  const t = useT();
  const hasMachines = machines.length > 0;

  return (
    <section id="machines" aria-labelledby="machines-title" className="scroll-mt-20 bg-white py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeading
            id="machines-title"
            numeral="II"
            eyebrow={t("common.nav.machines")}
            title={t("landing.machines.title")}
            intro={t("landing.machines.intro")}
          />
          <Reveal delay={120} className="shrink-0">
            <Link
              href="/register"
              className="inline-flex items-center gap-2 rounded-md text-sm font-semibold text-emerald-700 hover:text-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40"
            >
              {t("landing.machines.openAccountToInvest")}
              <Icon name="arrowRight" className="h-4 w-4" />
            </Link>
          </Reveal>
        </div>

        {hasMachines ? (
          <ul className={`mx-auto mt-12 grid gap-6 lg:mt-14 ${gridColumns(machines.length)}`}>
            {machines.map((machine: PublicMachine, i: number) => (
              <Reveal as="li" key={machine.id} delay={(i % 4) * 100}>
                <MachineCard machine={machine} />
              </Reveal>
            ))}
          </ul>
        ) : (
          <>
            <ul className="mt-12 grid gap-6 sm:grid-cols-2 lg:mt-14 xl:grid-cols-4">
              {CATEGORIES.map((category: Category, i: number) => (
                <Reveal as="li" key={category} delay={(i % 4) * 100}>
                  <CategoryCard category={category} />
                </Reveal>
              ))}
            </ul>
            <p className="mt-8 text-sm text-metal-600">{t("landing.machines.preparing")}</p>
          </>
        )}

        {hasMachines && (
          <p className="mt-10 max-w-3xl text-sm leading-relaxed text-metal-600">
            {t("landing.machines.riskNote")}{" "}
            <a href="#faq" className="font-medium text-metal-900 underline decoration-metal-300 underline-offset-4 hover:decoration-metal-900">
              {t("landing.machines.readRisks")}
            </a>
            .
          </p>
        )}

        <MiningExplainer />
      </div>
    </section>
  );
}
