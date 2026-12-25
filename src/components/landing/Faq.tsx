"use client";

import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";
import { Icon } from "./icons";
import SectionHeading from "./SectionHeading";

const QUESTION_KEYS = ["where", "payouts", "deposit", "withdraw", "guarantee", "follow"];

export default function Faq() {
  const t = useT();

  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-20 border-t border-metal-100 bg-white py-20 sm:py-28">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:gap-16 lg:px-8">
        <div className="lg:col-span-4">
          <div className="lg:sticky lg:top-28">
            <SectionHeading
              id="faq-title"
              numeral="IV"
              eyebrow={t("landing.faq.eyebrow")}
              title={t("landing.faq.title")}
              intro={t("landing.faq.intro")}
            />
          </div>
        </div>

        <Reveal className="lg:col-span-8" delay={100}>
          <div className="divide-y divide-metal-100 border-y border-metal-100">
            {QUESTION_KEYS.map((key: string) => (
              <details key={key} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 rounded-lg py-5 text-left text-base font-semibold text-metal-900 transition-colors hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40 sm:py-6 sm:text-lg [&::-webkit-details-marker]:hidden">
                  {t(`landing.faq.items.${key}.q`)}
                  <span
                    aria-hidden="true"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-metal-50 text-metal-600 ring-1 ring-metal-100 transition-[rotate,transform,background-color,color] duration-300 ease-out-expo group-open:rotate-45 group-open:bg-emerald-600 group-open:text-white group-open:ring-emerald-600"
                  >
                    <Icon name="plus" className="h-4 w-4" />
                  </span>
                </summary>
                <div className="pb-6 pr-12 leading-relaxed text-metal-600 group-open:animate-nx-fade">
                  {t(`landing.faq.items.${key}.a`)}
                </div>
              </details>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
