"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/i18n/LanguageProvider";
import type { PromoSlide } from "@/components/home/PromoCarousel";
import FlyerSlide from "./FlyerSlide";
import { FLYER_COLUMNS, isFlyerDesign, isFlyerLive, type Flyer } from "./flyer-model";

/*
 * The signed-in user's live flyers for the dashboard carousel.
 *
 * RLS already limits a user to live flyers (0016); the same rule is applied here
 * again because an admin's session can read every flyer. Language: a flyer with no
 * locale shows to everyone, otherwise only to users reading that language.
 * Any error (for example the table not created yet) gives an empty list, never a
 * broken dashboard.
 */

const CACHE_MS = 120_000;
let cache: { at: number; rows: Flyer[] } | null = null;

async function fetchLiveFlyers(): Promise<Flyer[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.rows;
  try {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("flyers")
      .select(FLYER_COLUMNS)
      .eq("active", true)
      .lte("starts_at", new Date().toISOString())
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(20);
    if (error || !Array.isArray(data)) return [];
    const rows = (data as unknown as Flyer[]).filter((f: Flyer) => isFlyerDesign(f.design));
    cache = { at: Date.now(), rows };
    return rows;
  } catch {
    return [];
  }
}

export function useFlyers(): { flyers: Flyer[]; ready: boolean } {
  const { locale } = useLanguage();
  const [rows, setRows] = useState<Flyer[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchLiveFlyers().then((list: Flyer[]) => {
      if (!cancelled) setRows(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const flyers = useMemo(() => {
    const now = Date.now();
    return (rows ?? []).filter((f: Flyer) => isFlyerLive(f, now) && (f.locale === null || f.locale === locale));
  }, [rows, locale]);

  return { flyers, ready: rows !== null };
}

/** The live flyers as carousel slides (PromoCarousel's custom kind). */
export function useFlyerSlides(): { slides: PromoSlide[]; ready: boolean } {
  const { flyers, ready } = useFlyers();
  const slides = useMemo(
    () =>
      flyers.map(
        (flyer: Flyer, i: number): PromoSlide => ({
          id: `flyer-${flyer.id}`,
          kind: "custom",
          label: flyer.title,
          render: ({ active }: { active: boolean }) => <FlyerSlide flyer={flyer} active={active} eager={i === 0} />,
        })
      ),
    [flyers]
  );
  return { slides, ready };
}
