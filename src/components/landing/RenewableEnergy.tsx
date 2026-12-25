"use client";

import Image from "next/image";
import type { CSSProperties } from "react";
import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";
import { bpsToPercent, formatMoney } from "@/lib/utils";
import { payoutPerCycle, type PublicMachine } from "./data";
import { Icon, type IconName } from "./icons";
import SectionHeading from "./SectionHeading";

type Point = { icon: IconName; key: string };

const POINTS: Point[] = [
  { icon: "bolt", key: "demand" },
  { icon: "solar", key: "spread" },
  { icon: "personCheck", key: "authorised" },
  { icon: "ledger", key: "ledger" },
];

function PayoutExample({ machine }: { machine?: PublicMachine }) {
  const t = useT();
  const term = machine?.term_cycles ?? null;
  const cycleText =
    machine && machine.period_days === 1
      ? t("landing.cycle.daily")
      : machine
        ? t("landing.cycle.every", { days: machine.period_days })
        : "";

  return (
    <div className="l-card reveal-item relative mx-4 -mt-20 p-5 sm:mx-8 sm:p-6" style={{ "--nx-i": 2 } as CSSProperties}>
      <p className="l-eyebrow">{t("landing.energy.example.eyebrow")}</p>
      <p className="mt-3 text-base font-semibold text-metal-900">
        {t("landing.energy.example.formulaStart")} <span className="text-metal-500">×</span>{" "}
        {t("landing.energy.example.formulaEnd")}
      </p>
      {machine ? (
        <>
          <p className="mt-3 rounded-lg bg-metal-50 px-3 py-2.5 text-sm tabular-nums text-metal-700 ring-1 ring-metal-100">
            {machine.name}: {formatMoney(machine.price_cents)} × {bpsToPercent(machine.rate_bps)} ={" "}
            <span className="font-semibold text-emerald-700">
              {formatMoney(payoutPerCycle(machine.price_cents, machine.rate_bps))}
            </span>{" "}
            {cycleText}
          </p>
          <p className="mt-3 text-xs leading-relaxed text-metal-500">
            {term !== null
              ? t("landing.energy.example.returnedAfter", {
                  cycles: t(term === 1 ? "landing.cycle.one" : "landing.cycle.other", { count: term }),
                  amount: formatMoney(machine.price_cents),
                })
              : t("landing.energy.example.returnedAtEnd")}
            {t("landing.energy.example.basedOnTerms")}
          </p>
        </>
      ) : (
        <p className="mt-3 text-xs leading-relaxed text-metal-500">
          {t("landing.energy.example.returnedAtEnd")}
          {t("landing.energy.example.noGuarantee")}
        </p>
      )}
    </div>
  );
}

export default function RenewableEnergy({ example }: { example?: PublicMachine }) {
  const t = useT();

  return (
    <section id="renewable-energy" aria-labelledby="renewable-title" className="scroll-mt-20 py-20 sm:py-28">
      <div className="mx-auto grid max-w-7xl items-start gap-14 px-4 sm:px-6 lg:grid-cols-12 lg:gap-16 lg:px-8">
        <Reveal className="lg:sticky lg:top-28 lg:col-span-5">
          <div className="relative aspect-[4/5] overflow-hidden rounded-[28px] bg-linear-to-br from-metal-200 to-metal-100 ring-1 ring-metal-900/5 sm:aspect-[16/11] lg:aspect-[4/5]">
            <Image
              src="/images/team-meeting.jpg"
              alt={t("landing.energy.imageAlt")}
              fill
              sizes="(min-width: 1024px) 40vw, 100vw"
              className="reveal-media object-cover"
            />
          </div>
          <PayoutExample machine={example} />
        </Reveal>

        <div className="lg:col-span-7 lg:pt-6">
          <SectionHeading
            id="renewable-title"
            numeral="III"
            eyebrow={t("common.nav.renewableEnergy")}
            title={t("landing.energy.title")}
            intro={t("landing.energy.intro")}
          />

          <ul className="mt-12 space-y-9">
            {POINTS.map((point: Point, i: number) => (
              <Reveal as="li" key={point.key} delay={i * 90} className="flex gap-5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-700 ring-1 ring-metal-200">
                  <Icon name={point.icon} className="h-6 w-6" />
                </span>
                <div>
                  <h3 className="text-lg font-semibold text-metal-900">{t(`landing.energy.points.${point.key}.title`)}</h3>
                  <p className="mt-2 leading-relaxed text-metal-600 text-pretty">
                    {t(`landing.energy.points.${point.key}.text`)}
                  </p>
                </div>
              </Reveal>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
