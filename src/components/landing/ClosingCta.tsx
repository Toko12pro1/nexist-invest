"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import NexisLogo from "@/components/brand/NexisLogo";
import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";
import { Icon } from "./icons";
import styles from "./landing.module.css";

export default function ClosingCta() {
  const t = useT();

  return (
    <section aria-labelledby="closing-title" className="nx-ink nx-cta relative isolate overflow-hidden bg-metal-900 py-20 text-white sm:py-28">
      {/* Fine concentric rings, like the sweep of a turbine or the arc of the sun: quiet texture, no glow.
          They settle outwards once, from the centre, when the section scrolls in. */}
      <Reveal variant="fade" className="pointer-events-none absolute inset-0 -z-10">
        <svg
          aria-hidden="true"
          className="nx-rings absolute left-1/2 top-1/2 h-[900px] w-[900px] -translate-x-1/2 -translate-y-1/2 text-white/[0.05]"
          viewBox="0 0 900 900"
          fill="none"
        >
          {[120, 200, 280, 360, 440].map((r: number, i: number) => (
            <circle
              key={r}
              cx="450"
              cy="450"
              r={r}
              stroke="currentColor"
              strokeWidth="1"
              className={styles.ring}
              style={{ "--ring": i } as CSSProperties}
            />
          ))}
        </svg>
      </Reveal>

      <div className="mx-auto flex max-w-3xl flex-col items-center px-4 text-center sm:px-6">
        <Reveal>
          <NexisLogo tone="silver" className="w-[200px] sm:w-[240px]" />
        </Reveal>
        <Reveal delay={90}>
          <h2 id="closing-title" className="mt-10 text-3xl font-semibold tracking-tight text-balance sm:text-4xl lg:text-5xl">
            {t("landing.closing.title")}
          </h2>
        </Reveal>
        <Reveal delay={180}>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-metal-200 sm:text-lg">
            {t("landing.closing.text")}
          </p>
        </Reveal>
        <Reveal delay={270}>
          <Link href="/register" className="l-btn-primary group mt-9 px-8 py-3.5 text-base focus-visible:ring-emerald-400/40">
            {t("common.action.openAccount")}
            <Icon name="arrowRight" className="h-4 w-4 transition-transform duration-300 ease-out-quint group-hover:translate-x-0.5" />
          </Link>
        </Reveal>
      </div>
    </section>
  );
}
