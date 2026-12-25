"use client";

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";
import { Icon, type IconName } from "./icons";

type Extra = { icon: IconName; key: string };

const EXTRAS: Extra[] = [
  { icon: "play", key: "videos" },
  { icon: "tasks", key: "tasks" },
];

/** Stagger step for a child of the card's Reveal (see .reveal-item in globals.css). */
const step = (i: number): CSSProperties => ({ "--nx-i": i }) as CSSProperties;

export default function EarnMore() {
  const t = useT();

  return (
    <section aria-labelledby="earn-title" className="pb-20 sm:pb-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <Reveal>
          <div className="l-card grid overflow-hidden md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
            <div className="relative aspect-[16/10] overflow-hidden bg-linear-to-br from-metal-200 to-metal-100 md:aspect-auto md:min-h-[320px]">
              <Image
                src="/images/people-phone.jpg"
                alt={t("landing.earn.imageAlt")}
                fill
                sizes="(min-width: 1024px) 33vw, (min-width: 768px) 42vw, 100vw"
                className="reveal-media object-cover"
              />
            </div>

            <div className="p-6 sm:p-10 lg:p-12">
              <div className="reveal-item" style={step(1)}>
                <p className="l-eyebrow">{t("landing.earn.eyebrow")}</p>
                <h2 id="earn-title" className="mt-3 text-2xl font-semibold tracking-tight text-balance text-metal-900 sm:text-3xl">
                  {t("landing.earn.title")}
                </h2>
              </div>

              <ul className="mt-8 grid gap-6 sm:grid-cols-2">
                {EXTRAS.map((extra: Extra, i: number) => (
                  <li key={extra.key} className="reveal-item flex gap-4" style={step(i + 2)}>
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/15">
                      <Icon name={extra.icon} className="h-5 w-5" />
                    </span>
                    <div>
                      <h3 className="font-semibold text-metal-900">{t(`landing.earn.${extra.key}.title`)}</h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-metal-600">{t(`landing.earn.${extra.key}.text`)}</p>
                    </div>
                  </li>
                ))}
              </ul>

              <div
                className="reveal-item mt-8 flex flex-col gap-4 border-t border-metal-100 pt-6 sm:flex-row sm:items-center sm:justify-between"
                style={step(EXTRAS.length + 2)}
              >
                <p className="text-sm text-metal-600">{t("landing.earn.note")}</p>
                <Link href="/register" className="l-btn-ghost shrink-0 px-5 py-2.5 text-sm">
                  {t("landing.earn.cta")}
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
