"use client";

import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";
import { Icon, type IconName } from "./icons";
import styles from "./landing.module.css";

type Commitment = { icon: IconName; key: string };

const COMMITMENTS: Commitment[] = [
  { icon: "phone", key: "deposits" },
  { icon: "eye", key: "fees" },
  { icon: "ledger", key: "ledger" },
  { icon: "personCheck", key: "review" },
];

const COUNTRY_KEYS = [
  "cameroon",
  "ivoryCoast",
  "senegal",
  "benin",
  "burkinaFaso",
  "mali",
  "niger",
  "togo",
  "guineaBissau",
  "gabon",
  "congo",
  "chad",
  "centralAfricanRepublic",
  "equatorialGuinea",
];

function CountryList({ names, hidden = false }: { names: string[]; hidden?: boolean }) {
  return (
    <ul className="flex shrink-0 items-center gap-10 pr-10" aria-hidden={hidden || undefined}>
      {names.map((country: string) => (
        <li key={country} className="flex items-center gap-3 whitespace-nowrap text-sm font-medium text-metal-600">
          <span className="h-1 w-1 rotate-45 bg-emerald-600" aria-hidden="true" />
          {country}
        </li>
      ))}
    </ul>
  );
}

export default function TrustStrip() {
  const t = useT();
  const countries = COUNTRY_KEYS.map((key: string) => t(`landing.trust.countries.${key}`));

  return (
    <section aria-label={t("landing.trust.aria")} className="border-y border-metal-100 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <ul className="grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-x-0">
          {COMMITMENTS.map((item: Commitment, i: number) => (
            <Reveal
              as="li"
              key={item.key}
              delay={i * 90}
              className={`flex gap-4 lg:flex-col lg:gap-5 ${i > 0 ? "lg:border-l lg:border-metal-100 lg:px-8" : "lg:pr-8"}`}
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-metal-50 text-emerald-700 ring-1 ring-metal-100">
                <Icon name={item.icon} className="h-6 w-6" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-metal-900">{t(`landing.trust.${item.key}.title`)}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-metal-600">{t(`landing.trust.${item.key}.text`)}</p>
              </div>
            </Reveal>
          ))}
        </ul>
      </div>

      <div className="border-t border-metal-100 bg-metal-50/60">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:gap-8 sm:px-6 lg:px-8">
          <p className="shrink-0 text-xs font-semibold uppercase tracking-[0.18em] text-metal-500">{t("landing.trust.zone")}</p>
          <div className={`min-w-0 flex-1 overflow-hidden ${styles.marqueeMask}`}>
            <div className={`flex w-max animate-nx-marquee ${styles.marqueeTrack}`}>
              <CountryList names={countries} />
              <CountryList names={countries} hidden />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
