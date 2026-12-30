"use client";

import Link from "next/link";
import { useT } from "@/i18n/LanguageProvider";
import GameArt, { type GameSlug } from "./GameArt";

/* Full class strings so Tailwind sees them: a soft glow under the badge in the game's colour. */
const BADGE_GLOW: Record<GameSlug, string> = {
  dice: "shadow-[0_10px_22px_-10px_rgba(16,185,129,0.75)]",
  coinflip: "shadow-[0_10px_22px_-10px_rgba(245,158,11,0.8)]",
  mines: "shadow-[0_10px_22px_-10px_rgba(14,165,233,0.8)]",
  roulette: "shadow-[0_10px_22px_-10px_rgba(225,29,72,0.75)]",
  wheel: "shadow-[0_10px_22px_-10px_rgba(139,92,246,0.8)]",
};

function FairChip({ className = "" }: { className?: string }) {
  const t = useT();
  return (
    <span
      className={`items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-600/20 ${className}`}
    >
      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
      </svg>
      {t("casino.common.provablyFair")}
    </span>
  );
}

/** Demo rounds are drawn in the browser and not committed, so they get this chip instead of "Provably fair". */
function DemoChip({ className = "" }: { className?: string }) {
  const t = useT();
  return (
    <span className={`items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20 ${className}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
      {t("casino.demo.chip")}
    </span>
  );
}

/** Top of every game page: back to the lobby, the game's art badge, title and fairness (or demo) chip. */
export default function GameHeader({
  game,
  title,
  subtitle,
  playing = false,
  demo = false,
}: {
  game: GameSlug;
  title: string;
  subtitle: string;
  playing?: boolean;
  demo?: boolean;
}) {
  const t = useT();
  const Chip = demo ? DemoChip : FairChip;
  return (
    <div className="mb-6 flex items-center gap-3 sm:gap-4">
      <Link
        href="/casino"
        aria-label={t("casino.common.backToCasino")}
        className="group inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-metal-200 bg-white text-metal-600 shadow-[0_1px_2px_rgba(27,33,40,0.05)] transition-colors hover:border-metal-300 hover:text-metal-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/25"
      >
        <svg className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5 motion-reduce:transition-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
        </svg>
      </Link>
      <GameArt game={game} variant="badge" active={playing} className={`shrink-0 ${BADGE_GLOW[game]}`} />
      <div className="min-w-0 flex-1">
        <h1 className="font-display text-xl leading-tight font-bold tracking-wide break-words text-metal-900 sm:text-2xl">{title}</h1>
        <p className="mt-0.5 text-sm leading-snug text-metal-500">{subtitle}</p>
        <Chip className="mt-1.5 inline-flex sm:hidden" />
      </div>
      <Chip className="hidden shrink-0 sm:inline-flex" />
    </div>
  );
}
