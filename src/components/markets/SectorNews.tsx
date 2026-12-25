"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import Reveal from "@/components/motion/Reveal";
import { useLanguage } from "@/i18n/LanguageProvider";
import { NEWS_SECTORS, type NewsSector } from "@/lib/markets/constants";
import type { NewsByLang, NewsItem, SectorNews as SectorNewsData } from "@/lib/markets/news";
import { ExternalIcon, LocalDate } from "./format";

function Headline({ item, index }: { item: NewsItem; index: number }) {
  const { t } = useLanguage();
  return (
    <li className="animate-nx-rise" style={{ animationDelay: `${index * 50}ms` }}>
      <a
        href={item.link}
        target="_blank"
        rel="noopener noreferrer"
        className="group flex h-full gap-4 rounded-xl px-3 py-4 transition-colors duration-200 hover:bg-metal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40 sm:px-4"
      >
        <span className="mt-0.5 font-mono text-xs font-semibold text-metal-400 tabular-nums" aria-hidden="true">
          {String(index + 1).padStart(2, "0")}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium leading-snug text-metal-900 text-pretty group-hover:text-emerald-800">
            {item.title}
            <ExternalIcon className="ml-1.5 inline h-3.5 w-3.5 align-[-2px] text-metal-400 transition-colors group-hover:text-emerald-700" />
            <span className="sr-only"> ({t("markets.news.newTab")})</span>
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-metal-500">
            {item.source && <span className="font-medium text-metal-600">{item.source}</span>}
            {item.source && item.publishedAt && <span aria-hidden="true">·</span>}
            <LocalDate iso={item.publishedAt} mode="dayMonth" />
          </span>
        </span>
      </a>
    </li>
  );
}

export default function SectorNews({ news }: { news: NewsByLang }) {
  const { t, locale } = useLanguage();
  const [active, setActive] = useState<NewsSector>("solar");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // French readers get French headlines; every other language gets the English edition.
  const feed: SectorNewsData[] = locale === "fr" ? news.fr : news.en;
  const current = feed.find((entry: SectorNewsData) => entry.sector === active);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = NEWS_SECTORS.indexOf(active);
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % NEWS_SECTORS.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + NEWS_SECTORS.length) % NEWS_SECTORS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = NEWS_SECTORS.length - 1;
    else return;
    event.preventDefault();
    setActive(NEWS_SECTORS[next]);
    tabRefs.current[next]?.focus();
  }

  return (
    <section aria-labelledby="news-title" className="border-y border-metal-100 bg-metal-50/50">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <Reveal className="max-w-2xl">
          <p className="l-eyebrow">{t("markets.news.eyebrow")}</p>
          <h2 id="news-title" className="mt-3 text-2xl font-semibold tracking-tight text-metal-900 sm:text-3xl">
            {t("markets.news.title")}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-metal-600 sm:text-base">{t("markets.news.intro")}</p>
        </Reveal>

        <Reveal delay={80} className="l-card mt-8 overflow-hidden">
          <div
            role="tablist"
            aria-label={t("markets.news.tabsLabel")}
            onKeyDown={onKeyDown}
            className="flex gap-1 overflow-x-auto border-b border-metal-100 bg-white px-2 pt-2 [scrollbar-width:none]"
          >
            {NEWS_SECTORS.map((sector: NewsSector, i: number) => {
              const selected = sector === active;
              return (
                <button
                  key={sector}
                  ref={(el: HTMLButtonElement | null) => {
                    tabRefs.current[i] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`news-tab-${sector}`}
                  aria-selected={selected}
                  aria-controls={`news-panel-${sector}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActive(sector)}
                  className={`relative shrink-0 whitespace-nowrap rounded-t-lg px-3.5 py-3 text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600/40 sm:px-4 ${
                    selected ? "text-metal-900" : "text-metal-500 hover:text-metal-800"
                  }`}
                >
                  {t(`markets.news.sector.${sector}`)}
                  {selected && (
                    <span aria-hidden="true" className="absolute inset-x-3 bottom-0 h-0.5 origin-left rounded-full bg-emerald-600 animate-nx-grow-x" />
                  )}
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            id={`news-panel-${active}`}
            aria-labelledby={`news-tab-${active}`}
            tabIndex={0}
            className="p-2 focus-visible:outline-none sm:p-3"
          >
            {current?.items ? (
              <ol key={`${locale}-${active}`} className="grid divide-y divide-metal-100 md:grid-cols-2 md:gap-x-6 md:divide-y-0">
                {current.items.map((item: NewsItem, i: number) => (
                  <Headline key={item.link} item={item} index={i} />
                ))}
              </ol>
            ) : (
              <p className="m-3 rounded-xl border border-dashed border-metal-200 bg-metal-50/60 px-4 py-6 text-sm text-metal-600">
                {t("markets.news.unavailable")}
              </p>
            )}
          </div>
        </Reveal>

        <p className="mt-4 text-xs leading-relaxed text-metal-500">{t("markets.news.attribution")}</p>
      </div>
    </section>
  );
}
