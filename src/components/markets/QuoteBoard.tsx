"use client";

import type { ReactNode } from "react";
import Reveal from "@/components/motion/Reveal";
import { useT } from "@/i18n/LanguageProvider";
import { FCFA_PER_EUR, SOURCE_URLS } from "@/lib/markets/constants";
import type { BitcoinQuote, BrvmSnapshot, BvmacSnapshot, IndexQuote, ShareQuote } from "@/lib/markets/quotes";
import { Change, ExternalIcon, LocalDate, formatNumber, useLocale } from "./format";

type QuoteBoardProps = {
  bitcoin: BitcoinQuote | null;
  brvm: BrvmSnapshot | null;
  bvmac: BvmacSnapshot | null;
};

function SourceLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 rounded text-metal-500 underline-offset-4 transition-colors hover:text-metal-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40"
    >
      {label}
      <ExternalIcon className="h-3 w-3" />
    </a>
  );
}

function Panel({
  code,
  place,
  title,
  delay,
  footer,
  children,
}: {
  code: string;
  place: string;
  title: string;
  delay: number;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <Reveal as="article" delay={delay} className="l-card flex flex-col overflow-hidden">
      <header className="flex items-center justify-between gap-3 border-b border-metal-100 bg-metal-50/70 px-5 py-3">
        <span className="font-mono text-xs font-semibold tracking-[0.12em] text-metal-800">{code}</span>
        <span className="truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-metal-500">{place}</span>
      </header>
      <div className="flex flex-1 flex-col px-5 pb-5 pt-4">
        <h3 className="text-sm font-medium text-metal-600">{title}</h3>
        <div className="mt-2 flex flex-1 flex-col">{children}</div>
      </div>
      <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-metal-100 px-5 py-3 text-xs text-metal-500">
        {footer}
      </footer>
    </Reveal>
  );
}

function Unavailable() {
  const t = useT();
  return (
    <p className="mt-1 rounded-xl border border-dashed border-metal-200 bg-metal-50/60 px-4 py-5 text-sm leading-relaxed text-metal-600">
      {t("markets.common.unavailable")}
    </p>
  );
}

function BitcoinPanel({ quote }: { quote: BitcoinQuote | null }) {
  const t = useT();
  const locale = useLocale();
  return (
    <Panel
      code="BTC / FCFA"
      place={t("markets.btc.place")}
      title={t("markets.btc.title")}
      delay={0}
      footer={<SourceLink href={SOURCE_URLS.coingecko} label={t("markets.btc.source")} />}
    >
      {quote ? (
        <>
          <p className="text-[1.75rem] font-semibold leading-tight tracking-tight text-metal-900 tabular-nums sm:text-3xl">
            {formatNumber(quote.priceFcfa, 0, locale)}
            <span className="ml-1.5 text-base font-medium text-metal-500">FCFA</span>
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Change value={quote.change24hPct} label={t("markets.btc.window")} size="md" />
          </div>
          <dl className="mt-auto grid gap-1.5 pt-5 text-xs text-metal-500">
            <div className="flex justify-between gap-3">
              <dt>{t("markets.btc.inEuro")}</dt>
              <dd className="tabular-nums text-metal-700">{formatNumber(quote.priceEur, 0, locale)} €</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>{t("markets.btc.peg")}</dt>
              <dd className="tabular-nums text-metal-700">1 € = {formatNumber(FCFA_PER_EUR, 3, locale)} FCFA</dd>
            </div>
            {quote.asOf && (
              <div className="flex justify-between gap-3">
                <dt>{t("markets.common.asOf")}</dt>
                <dd className="tabular-nums text-metal-700">
                  <LocalDate iso={quote.asOf} mode="datetime" />
                </dd>
              </div>
            )}
          </dl>
        </>
      ) : (
        <Unavailable />
      )}
    </Panel>
  );
}

function IndexRow({ quote }: { quote: IndexQuote }) {
  const t = useT();
  const locale = useLocale();
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <span className="text-sm text-metal-700">{t(`markets.brvm.index.${quote.key}`)}</span>
      <span className="flex items-center gap-2">
        <span className="text-sm font-semibold tabular-nums text-metal-900">{formatNumber(quote.close, 2, locale)}</span>
        <Change value={quote.changePct} />
      </span>
    </li>
  );
}

function BrvmPanel({ snapshot }: { snapshot: BrvmSnapshot | null }) {
  const t = useT();
  const locale = useLocale();
  const composite = snapshot?.indices.find((q: IndexQuote) => q.key === "composite") ?? null;
  const others = snapshot?.indices.filter((q: IndexQuote) => q.key !== "composite") ?? [];

  return (
    <Panel
      code="BRVM-C"
      place={t("markets.brvm.place")}
      title={t("markets.brvm.title")}
      delay={90}
      footer={
        <>
          {snapshot?.updatedAt && (
            <span>
              {t("markets.common.updated")} <LocalDate iso={snapshot.updatedAt} utc />
            </span>
          )}
          <SourceLink href={SOURCE_URLS.brvm} label={t("markets.brvm.source")} />
        </>
      }
    >
      {composite ? (
        <>
          <p className="text-[1.75rem] font-semibold leading-tight tracking-tight text-metal-900 tabular-nums sm:text-3xl">
            {formatNumber(composite.close, 2, locale)}
            <span className="ml-1.5 text-base font-medium text-metal-500">{t("markets.brvm.points")}</span>
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <Change value={composite.changePct} size="md" />
            <span className="text-xs text-metal-500 tabular-nums">
              {t("markets.brvm.previous", { value: formatNumber(composite.previousClose, 2, locale) })}
            </span>
          </div>
          {others.length > 0 && (
            <div className="mt-auto pt-5">
              <ul className="divide-y divide-metal-100 border-t border-metal-100">
                {others.map((q: IndexQuote) => (
                  <IndexRow key={q.key} quote={q} />
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <Unavailable />
      )}
    </Panel>
  );
}

function BvmacPanel({ snapshot }: { snapshot: BvmacSnapshot | null }) {
  const t = useT();
  const locale = useLocale();
  const shares = snapshot?.shares.slice(0, 8) ?? [];

  return (
    <Panel
      code="BVMAC"
      place={t("markets.bvmac.place")}
      title={t("markets.bvmac.title")}
      delay={180}
      footer={
        <>
          {snapshot?.sessionDate && (
            <span>
              {t("markets.bvmac.session")} <LocalDate iso={snapshot.sessionDate} utc />
            </span>
          )}
          {snapshot?.bulletinUrl && <SourceLink href={snapshot.bulletinUrl} label={t("markets.bvmac.bulletin")} />}
          <SourceLink href={SOURCE_URLS.bvmac} label={t("markets.bvmac.source")} />
        </>
      }
    >
      {snapshot ? (
        <>
          {snapshot.marketCapFcfa !== null && (
            <p className="text-xl font-semibold leading-tight tracking-tight text-metal-900 tabular-nums sm:text-2xl">
              {formatNumber(snapshot.marketCapFcfa, 0, locale)}
              <span className="ml-1.5 text-sm font-medium text-metal-500">FCFA</span>
            </p>
          )}
          <p className="mt-2 text-xs leading-relaxed text-metal-500">{t("markets.bvmac.noIndex")}</p>
          {shares.length > 0 && (
            <div className="mt-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-metal-500">{t("markets.bvmac.shares")}</p>
              <ul className="mt-1 divide-y divide-metal-100">
                {shares.map((share: ShareQuote) => (
                  <li key={share.name} className="flex items-center justify-between gap-3 py-1.5">
                    <span className="min-w-0 truncate text-sm text-metal-700">{share.name}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-semibold tabular-nums text-metal-900">{formatNumber(share.close, 0, locale)}</span>
                      <Change value={share.changePct} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <Unavailable />
      )}
    </Panel>
  );
}

export default function QuoteBoard({ bitcoin, brvm, bvmac }: QuoteBoardProps) {
  const t = useT();
  return (
    <section aria-labelledby="closing-title" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <Reveal className="max-w-2xl">
        <p className="l-eyebrow">{t("markets.closing.eyebrow")}</p>
        <h2 id="closing-title" className="mt-3 text-2xl font-semibold tracking-tight text-metal-900 sm:text-3xl">
          {t("markets.closing.title")}
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-metal-600 sm:text-base">{t("markets.closing.intro")}</p>
      </Reveal>
      <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        <BitcoinPanel quote={bitcoin} />
        <BrvmPanel snapshot={brvm} />
        <BvmacPanel snapshot={bvmac} />
      </div>
    </section>
  );
}
