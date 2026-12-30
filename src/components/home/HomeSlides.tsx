"use client";

import v from "@/components/machines/visuals.module.css";
import { useT } from "@/i18n/LanguageProvider";
import { toneVars } from "@/lib/machine-visuals";
import { FestiveMotif, FestiveYear, promoBob, type PromoSlide } from "./PromoCarousel";

/*
 * The dashboard's hero slides: generic content only (a greeting and real features).
 * No promotional machines, promo codes, referral programmes, bonuses or return
 * figures here. Photos come from public/images and are credited in
 * src/lib/photo-credits.ts. Add a slide by appending to the array below.
 */

/** One quiet motif: a frosted tile holding a shield. */
function SecurityArt() {
  return (
    <div className={`absolute inset-3 ${promoBob}`}>
      <div className="flex h-full w-full items-center justify-center rounded-[2rem] bg-white/12 shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_18px_40px_-18px_rgb(0_0_0/0.55)] ring-1 ring-white/25">
        <span className={`${v.emblem} h-16 w-16 rounded-2xl`} style={toneVars("emerald")}>
          <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7} aria-hidden="true">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"
            />
          </svg>
        </span>
      </div>
    </div>
  );
}

/** Same window as the landing ribbon (NewYearRibbon.tsx): 20 Dec 2026 to 15 Jan 2027. */
function inNewYearSeason(): boolean {
  const now = Date.now();
  return now >= new Date(2026, 11, 20).getTime() && now < new Date(2027, 0, 16).getTime();
}

export function useHomeSlides(): PromoSlide[] {
  const t = useT();
  const newYear: PromoSlide[] = inNewYearSeason()
    ? [
        {
          id: "new-year-2027",
          tone: "emerald",
          display: true,
          title: (
            <>
              {t("invest.carousel.newYear.title")} <FestiveYear>2027</FestiveYear>
            </>
          ),
          subtitle: t("invest.carousel.newYear.subtitle"),
          art: <FestiveMotif />,
        },
      ]
    : [];
  return [
    ...newYear,
    {
      id: "deposit",
      tone: "teal",
      title: t("invest.carousel.deposit.title"),
      subtitle: t("invest.carousel.deposit.subtitle"),
      cta: { href: "/deposit", label: t("invest.carousel.deposit.cta") },
      image: { src: "/images/people-phone.jpg", position: "center 35%" },
    },
    {
      id: "machines",
      tone: "indigo",
      title: t("invest.carousel.machines.title"),
      subtitle: t("invest.carousel.machines.subtitle"),
      cta: { href: "/machines", label: t("invest.carousel.machines.cta") },
      image: { src: "/images/hero-solar.jpg" },
    },
    {
      id: "profile",
      tone: "blue",
      title: t("invest.carousel.profile.title"),
      subtitle: t("invest.carousel.profile.subtitle"),
      cta: { href: "/profile", label: t("invest.carousel.profile.cta") },
      art: <SecurityArt />,
    },
  ];
}
