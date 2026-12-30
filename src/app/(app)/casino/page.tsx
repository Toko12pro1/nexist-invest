"use client";

import Link from "next/link";
import { memo, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { useLanguage, useT } from "@/i18n/LanguageProvider";
import Reveal from "@/components/motion/Reveal";
import GameArt, { GAME_SLUGS, type GameSlug } from "./GameArt";
import l from "./lobby.module.css";

/** What a player may read about a game (RLS only returns enabled rows to players). */
type GameRow = {
  slug: string;
  enabled: boolean;
  house_edge_bps: number;
  min_bet_cents: number;
  max_bet_cents: number;
};
/** open = real money enabled (plus a Demo link); demo = not open for real money yet, playable in demo. */
type Status = "loading" | "open" | "demo";

/** Francs without the currency, for the low end of a range ("100 – 10 000 FCFA"). */
function francs(cents: number): string {
  return formatMoney(cents).replace(/\s*FCFA$/, "");
}

function ShieldCheck({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
    </svg>
  );
}

function PlayIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 5.6c0-.8.86-1.3 1.56-.9l9.3 5.4c.7.4.7 1.4 0 1.8l-9.3 5.4c-.7.4-1.56-.1-1.56-.9V5.6z" />
    </svg>
  );
}

/* Memoised: hovering one tile must not re-render the other four posters. */
const GameTile = memo(function GameTile({
  slug,
  featured,
  status,
  rtp,
  bets,
  range,
  active,
  onActive,
}: {
  slug: GameSlug;
  featured: boolean;
  status: Status;
  rtp: string | null;
  bets: string | null;
  range: string | null;
  active: boolean;
  onActive: (slug: GameSlug | null) => void;
}) {
  const t = useT();
  const demoOnly = status === "demo";
  // Real money open: the tile plays for real and a separate "Demo" pill (a sibling link) opens the demo.
  const demoLink = status === "open";
  const title = t(`casino.hub.games.${slug}.title`);
  const fact = t(`casino.hub.games.${slug}.fact`);
  // Cinzel is wide: a long single word ("multiplicateurs") gets a smaller size instead of breaking.
  const longWord = Math.max(...title.split(/\s+/).map((word) => word.length)) > 11;

  // With the Demo pill in the corner, phones have no room left for the shield: it shows from tablet width up.
  const fair = (
    <span className={`${l.fair} ${demoLink ? l.fairWide : ""}`} title={t("casino.common.provablyFair")}>
      <ShieldCheck className="h-3.5 w-3.5" />
      <span className="sr-only">{t("casino.common.provablyFair")}</span>
    </span>
  );
  const demoChip = (
    <span className={`${l.chip} ${l.chipDemo}`}>
      <span className={l.demoDot} aria-hidden="true" />
      {t("casino.demo.demoOnly")}
    </span>
  );

  const body = featured ? (
    <>
      <div className={l.art}>
        <GameArt game={slug} active={active} className="absolute inset-0" />
      </div>
      <div className={l.scrim} aria-hidden="true" />
      {/* The top-right corner is left free for the Demo pill. */}
      <div className={l.top}>
        {demoLink ? fair : <span />}
        {!demoLink && fair}
      </div>
      <div className={l.content}>
        <div>
          {demoOnly ? (
            demoChip
          ) : (
            <span className={l.chip}>
              <span className={l.chipDot} aria-hidden="true" />
              {fact}
            </span>
          )}
        </div>
        <h3 className={`${l.ftitle} ${longWord ? l.ftitleLong : ""}`}>{title}</h3>
        <p className={l.fdesc}>{t(`casino.hub.games.${slug}.desc`)}</p>
        {(rtp || bets) && (
          <div className={l.fmeta}>
            {rtp && <span className={l.chip}>{rtp}</span>}
            {bets && <span className={l.bets}>{bets}</span>}
          </div>
        )}
        <span className={l.play}>
          {demoOnly ? t("casino.demo.tryDemo") : t("casino.hub.playNow")}
          <PlayIcon />
        </span>
      </div>
    </>
  ) : (
    <>
      <div className={l.art}>
        <GameArt game={slug} active={active} className="absolute inset-0" />
      </div>
      <div className={l.scrim} aria-hidden="true" />
      <div className={l.top}>
        {demoOnly ? (
          <>
            {demoChip}
            {fair}
          </>
        ) : demoLink ? (
          <span className={l.topGroup}>
            {rtp && <span className={l.chip}>{rtp}</span>}
            {fair}
          </span>
        ) : (
          <>
            <span />
            {fair}
          </>
        )}
      </div>
      <div className={l.content}>
        <h3 className={`${l.title} ${longWord ? l.titleLong : ""}`}>{title}</h3>
        <p className={l.fact}>{fact}</p>
        <div className={l.foot}>
          {demoOnly ? (
            <span className={l.tryLabel}>{t("casino.demo.tryDemo")}</span>
          ) : (
            /* Narrow tile: the range alone shows; the "Bets" label stays for screen readers. */
            bets && range && (
              <span className={l.bets}>
                <span className="sr-only">{bets.replace(range, "").trim()} </span>
                {range}
              </span>
            )
          )}
          <span className={l.playDot} aria-hidden="true">
            <PlayIcon className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </>
  );

  return (
    <div className={l.wrap}>
      <Link
        href={demoOnly ? `/casino/${slug}?mode=demo` : `/casino/${slug}`}
        className={`${l.tile} ${featured ? l.featured : ""}`}
        data-game={slug}
        onMouseEnter={() => onActive(slug)}
        onMouseLeave={() => onActive(null)}
        onFocus={() => onActive(slug)}
        onBlur={() => onActive(null)}
      >
        {body}
      </Link>
      {demoLink && (
        <Link href={`/casino/${slug}?mode=demo`} className={l.demoPill} aria-label={t("casino.demo.demoAria", { game: title })}>
          {t("casino.demo.demoLink")}
        </Link>
      )}
    </div>
  );
});

export default function CasinoPage() {
  const t = useT();
  const { locale } = useLanguage();
  const [balance, setBalance] = useState(0);
  const [stats, setStats] = useState({ totalBets: 0, totalWon: 0 });
  // null while loading (or if the list could not be read): tiles stay plain links then.
  const [games, setGames] = useState<Partial<Record<GameSlug, GameRow>> | null>(null);
  const [active, setActive] = useState<GameSlug | null>(null);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const [walletRes, roundsRes, gamesRes] = await Promise.all([
        supabase.from("wallets").select("balance_cents").eq("user_id", user.id).single(),
        supabase.from("casino_rounds").select("stake_cents, payout_cents").eq("user_id", user.id),
        supabase.from("casino_games").select("slug, enabled, house_edge_bps, min_bet_cents, max_bet_cents"),
      ]);

      setBalance(walletRes.data?.balance_cents || 0);
      const rounds = roundsRes.data || [];
      setStats({
        totalBets: rounds.reduce((sum, r) => sum + r.stake_cents, 0),
        totalWon: rounds.reduce((sum, r) => sum + r.payout_cents, 0),
      });
      if (!gamesRes.error) {
        const map: Partial<Record<GameSlug, GameRow>> = {};
        for (const row of (gamesRes.data || []) as GameRow[]) {
          if ((GAME_SLUGS as string[]).includes(row.slug)) map[row.slug as GameSlug] = row;
        }
        setGames(map);
      }
    }
    load();
  }, []);

  const percent = useMemo(() => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }), [locale]);

  const statusOf = (slug: GameSlug): Status => (games === null ? "loading" : games[slug]?.enabled ? "open" : "demo");
  // Feature the first game that is open (dice while loading or when none is).
  const featured: GameSlug = (games && GAME_SLUGS.find((slug) => games[slug]?.enabled)) || "dice";
  const order: GameSlug[] = [featured, ...GAME_SLUGS.filter((slug) => slug !== featured)];
  const anyOpen = GAME_SLUGS.some((slug) => statusOf(slug) === "open");

  const facts = (slug: GameSlug) => {
    const row = games?.[slug];
    if (!row || !row.enabled) return { rtp: null, bets: null, range: null };
    const range = `${francs(row.min_bet_cents)} – ${formatMoney(row.max_bet_cents)}`;
    return {
      range,
      rtp: t("casino.hub.rtp", { value: percent.format((10000 - row.house_edge_bps) / 10000) }),
      bets: t("casino.hub.betRange", { range }),
    };
  };

  // Show the honest bottom line (payouts minus stakes), not gross winnings next to a green colour.
  const net = stats.totalWon - stats.totalBets;
  const netTone = net > 0 ? "text-emerald-700" : net < 0 ? "text-red-700" : "text-metal-700";

  return (
    <div>
      {/* Header */}
      <div className="mb-5 sm:mb-6">
        <span className="l-eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
          {t("casino.hub.eyebrow")}
        </span>
        <div className="mt-2 flex items-center justify-between gap-3">
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-metal-900 sm:text-3xl">{t("casino.hub.title")}</h1>
          <Link
            href="/limits"
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-metal-200 bg-white px-4 text-sm font-semibold text-metal-700 shadow-[0_1px_2px_rgba(27,33,40,0.05)] transition-colors hover:border-emerald-600/40 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/25"
          >
            <svg className="h-4 w-4 text-emerald-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 11-3 0m3 0a1.5 1.5 0 10-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-9.75 0h9.75" />
            </svg>
            {t("limits.nav")}
          </Link>
        </div>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-metal-500 sm:text-base">{t("casino.hub.subtitle")}</p>
      </div>

      {/* Balance and the honest totals */}
      <div className="mb-7 grid grid-cols-2 overflow-hidden rounded-2xl border border-metal-100 bg-white shadow-[0_1px_2px_rgba(27,33,40,0.04),0_8px_24px_-16px_rgba(27,33,40,0.16)] sm:grid-cols-3">
        <div className="col-span-2 flex items-center gap-3 border-b border-metal-100 px-5 py-4 sm:col-span-1 sm:border-r sm:border-b-0">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/15" aria-hidden="true">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a2.25 2.25 0 00-2.25-2.25H15a3 3 0 110-6h5.25A2.25 2.25 0 0121 6v6zm0 0v6a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 18V6a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 6m-19.5 6h19.5m-16.5 0h.008v.008H4.5V12z" />
            </svg>
          </span>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-metal-500">{t("casino.hub.stat.balance")}</div>
            <div className="mt-0.5 whitespace-nowrap font-heading text-xl font-semibold tracking-tight text-metal-900 tabular-nums sm:text-2xl">{formatMoney(balance)}</div>
          </div>
        </div>
        <div className="min-w-0 border-r border-metal-100 px-5 py-4">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-metal-500">{t("casino.hub.stat.wagered")}</div>
          <div className="mt-0.5 whitespace-nowrap font-heading text-lg font-semibold tracking-tight text-metal-700 tabular-nums sm:text-2xl">{formatMoney(stats.totalBets)}</div>
        </div>
        <div className="min-w-0 px-5 py-4">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-metal-500">{t("casino.hub.stat.net")}</div>
          <div className={`mt-0.5 whitespace-nowrap font-heading text-lg font-semibold tracking-tight tabular-nums sm:text-2xl ${netTone}`}>
            {`${net > 0 ? "+" : ""}${formatMoney(net)}`}
          </div>
        </div>
      </div>

      {/* Games */}
      <section aria-labelledby="casino-games">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="casino-games" className="text-[11px] font-semibold uppercase tracking-[0.16em] text-metal-500">
            {t("casino.hub.allGames")}
          </h2>
          <p className="text-xs text-metal-500">{t("casino.demo.lobbyNote")}</p>
        </div>
        <ul className={l.grid}>
          {order.map((slug, i) => {
            const { rtp, bets, range } = facts(slug);
            return (
              <Reveal as="li" key={slug} delay={i * 50} className={i === 0 ? l.featuredItem : ""}>
                <GameTile
                  slug={slug}
                  featured={i === 0}
                  status={statusOf(slug)}
                  rtp={rtp}
                  bets={bets}
                  range={range}
                  active={active === slug}
                  onActive={setActive}
                />
              </Reveal>
            );
          })}
        </ul>
      </section>

      {/* Responsible play: limits are reachable from the games area (owner rule). */}
      <Reveal delay={200} className="mt-7">
        <div className="flex flex-col gap-4 rounded-2xl border border-metal-100 bg-white p-5 shadow-[0_1px_2px_rgba(27,33,40,0.04)] sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <div className="flex items-start gap-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/15" aria-hidden="true">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-metal-900">{t("casino.hub.responsible.title")}</p>
              <p className="mt-0.5 text-sm leading-relaxed text-metal-600">{t("casino.hub.responsible.body")}</p>
              {anyOpen && <p className="mt-2 text-xs leading-relaxed text-metal-500">{t("casino.hub.rtpNote")}</p>}
            </div>
          </div>
          <Link
            href="/limits"
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-metal-200 bg-white px-4 text-sm font-semibold text-metal-800 transition-colors hover:border-emerald-600/40 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/25"
          >
            {t("limits.nav")}
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </Reveal>
    </div>
  );
}
