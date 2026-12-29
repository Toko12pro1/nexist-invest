"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@/i18n/LanguageProvider";
import { casinoError } from "./errors";
import { sha256Hex, verifyRound, type CasinoGame, type FairRound } from "./fairness";

type RevealedPair = {
  server_seed: string;
  server_seed_hash: string;
  client_seed: string;
  nonce: number;
};

type Commitment = {
  server_seed_hash: string;
  client_seed: string;
  nonce: number;
  previous: RevealedPair | null;
};

type Check = { hashOk: boolean; checked: number; matched: number };

const CLIENT_SEED_RE = /^[A-Za-z0-9._-]{1,64}$/;

/** A seed or hash: monospace, wraps anywhere, one tap selects it all, with a copy button. */
function SeedValue({ value, label, copyLabel, copiedLabel }: { value: string; label: string; copyLabel: string; copiedLabel: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked (insecure context or permission): the value stays selectable.
    }
  }

  return (
    <div className="relative">
      <code className="block min-h-11 select-all break-all rounded-xl bg-metal-50 py-2.5 pl-3 pr-12 font-mono text-[11px] leading-relaxed text-metal-800 ring-1 ring-inset ring-metal-100">
        {value}
      </code>
      <button
        type="button"
        onClick={copy}
        aria-label={`${copied ? copiedLabel : copyLabel}: ${label}`}
        title={copied ? copiedLabel : copyLabel}
        className="group/copy absolute right-0 top-0 flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl focus-visible:outline-none"
      >
        <span
          className={`flex h-7 w-7 items-center justify-center rounded-lg ring-1 ring-inset transition-colors group-focus-visible/copy:ring-2 group-focus-visible/copy:ring-emerald-600 ${
            copied ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20" : "bg-white text-metal-500 ring-metal-200 group-hover/copy:text-metal-900"
          }`}
        >
          {copied ? (
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.6} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" /></svg>
          ) : (
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true"><rect x="8.25" y="8.25" width="12" height="12" rx="2.25" /><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 8.25V6A2.25 2.25 0 0013.5 3.75H6A2.25 2.25 0 003.75 6v7.5A2.25 2.25 0 006 15.75h2.25" /></svg>
          )}
        </span>
      </button>
    </div>
  );
}

function SectionTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <h4 className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-metal-500">
      <span className="flex h-5 w-5 items-center justify-center rounded-md bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/15" aria-hidden="true">{icon}</span>
      {children}
    </h4>
  );
}

function StatusRow({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li
      className={`flex items-start gap-2.5 rounded-xl px-3 py-2.5 text-xs leading-relaxed ring-1 ring-inset ${
        ok ? "bg-emerald-50 text-emerald-900 ring-emerald-600/15" : "bg-red-50 text-red-800 ring-red-600/15"
      }`}
    >
      {ok ? (
        <svg className="mt-px h-4 w-4 shrink-0 text-emerald-700" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z" clipRule="evenodd" /></svg>
      ) : (
        <svg className="mt-px h-4 w-4 shrink-0 text-red-700" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z" clipRule="evenodd" /></svg>
      )}
      <span>{children}</span>
    </li>
  );
}

/**
 * The player's committed seed pair: the hash shown before any bet, the client
 * seed and the next nonce; "Reveal & rotate" shows the old server seed and
 * recomputes, in the browser, every round it decided.
 */
export default function FairnessPanel({ userId, game, refreshKey }: { userId: string; game: CasinoGame; refreshKey: number }) {
  const t = useT();
  const [commitment, setCommitment] = useState<Commitment | null>(null);
  const [newSeed, setNewSeed] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [check, setCheck] = useState<Check | null>(null);

  // Hash of the revealed pair already checked, so a reload after each bet does not re-check it.
  const checkedHash = useRef<string | null>(null);

  const verify = useCallback(async (pair: RevealedPair | null) => {
    if (!pair) { checkedHash.current = null; setCheck(null); return; }
    if (checkedHash.current === pair.server_seed_hash) return;
    checkedHash.current = pair.server_seed_hash;
    setCheck(null);
    const hashOk = (await sha256Hex(pair.server_seed)) === pair.server_seed_hash;
    const supabase = createClient();
    const { data } = await supabase
      .from("casino_rounds")
      .select("nonce, client_seed, server_seed, server_seed_hash, result")
      .eq("user_id", userId)
      .eq("server_seed_hash", pair.server_seed_hash)
      .limit(1000);
    const rounds = (data || []) as FairRound[];
    let checked = 0;
    let matched = 0;
    for (const round of rounds) {
      const ok = await verifyRound(round);
      if (ok === null) continue;
      checked++;
      if (ok) matched++;
    }
    setCheck({ hashOk, checked, matched });
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data, error: rpcError } = await supabase.rpc("casino_get_seed_commitment", { p_user_id: userId });
      if (cancelled) return;
      if (rpcError) { setError(casinoError(t, rpcError)); return; }
      const next = data as Commitment;
      setCommitment(next);
      verify(next.previous);
    })();
    return () => { cancelled = true; };
  }, [userId, refreshKey, t, verify]);

  async function rotate() {
    setError("");
    const seed = newSeed.trim();
    if (seed && !CLIENT_SEED_RE.test(seed)) { setError(t("casino.fair.errorClientSeed")); return; }
    setBusy(true);
    const supabase = createClient();
    const { data, error: rpcError } = await supabase.rpc("casino_rotate_seed", {
      p_user_id: userId,
      p_client_seed: seed || null,
    });
    setBusy(false);
    if (rpcError) { setError(casinoError(t, rpcError)); return; }
    const next = data as Commitment;
    setCommitment(next);
    setNewSeed("");
    verify(next.previous);
  }

  const prev = commitment?.previous ?? null;
  const copyLabels = { copyLabel: t("casino.fair.copy"), copiedLabel: t("casino.fair.copied") };

  return (
    <section className="card overflow-hidden p-0!">
      <div className="flex items-start gap-3 border-b border-metal-100 px-5 py-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/15" aria-hidden="true">
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
          </svg>
        </span>
        <div className="min-w-0">
          <h3 className="font-heading text-sm font-semibold text-metal-900">{t("casino.fair.title")}</h3>
          <p className="mt-1 text-xs leading-relaxed text-metal-600">{t("casino.fair.intro")}</p>
        </div>
      </div>

      <div className="space-y-5 px-5 py-5">
      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-relaxed text-red-700">
          <svg className="mt-px h-4 w-4 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-5a.75.75 0 01.75.75v4.5a.75.75 0 01-1.5 0v-4.5A.75.75 0 0110 5zm0 10a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" /></svg>
          <span>{error}</span>
        </div>
      )}

      <div>
        <SectionTitle
          icon={<svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}><path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" /></svg>}
        >
          {t("casino.fair.activeTitle")}
        </SectionTitle>
        {commitment ? (
          <dl className="space-y-3 text-xs">
            <div>
              <dt className="mb-1.5 font-medium text-metal-600">{t("casino.fair.hash")}</dt>
              <dd><SeedValue value={commitment.server_seed_hash} label={t("casino.fair.hash")} {...copyLabels} /></dd>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
              <div className="min-w-0">
                <dt className="mb-1.5 font-medium text-metal-600">{t("casino.fair.clientSeed")}</dt>
                <dd><SeedValue value={commitment.client_seed} label={t("casino.fair.clientSeed")} {...copyLabels} /></dd>
              </div>
              <div>
                <dt className="mb-1.5 text-right font-medium text-metal-600">{t("casino.fair.nonce")}</dt>
                <dd className="flex h-11 min-w-14 items-center justify-center rounded-xl bg-emerald-50 px-3 font-mono text-sm font-semibold tabular-nums text-emerald-800 ring-1 ring-inset ring-emerald-600/15">{commitment.nonce}</dd>
              </div>
            </div>
          </dl>
        ) : (
          <div className="space-y-3" aria-hidden="true">
            <div className="h-16 animate-pulse rounded-xl bg-metal-50 motion-reduce:animate-none" />
            <div className="h-11 animate-pulse rounded-xl bg-metal-50 motion-reduce:animate-none" />
          </div>
        )}
      </div>

      <div className="border-t border-metal-100 pt-5">
        <SectionTitle
          icon={<svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}><path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" /></svg>}
        >
          {t("casino.fair.changeTitle")}
        </SectionTitle>
        <label htmlFor={`fair-seed-${game}`} className="mb-1.5 block text-xs font-medium text-metal-600">{t("casino.fair.newClientSeed")}</label>
        <input
          id={`fair-seed-${game}`}
          type="text"
          value={newSeed}
          maxLength={64}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setNewSeed(e.target.value)}
          placeholder={t("casino.fair.newClientSeedPlaceholder")}
          className="input-field min-h-11 font-mono text-xs"
          aria-describedby={`fair-seed-${game}-hint`}
        />
        <p id={`fair-seed-${game}-hint`} className="mt-1.5 text-[11px] leading-relaxed text-metal-500">{t("casino.fair.rotateHint")}</p>
        <button
          type="button"
          onClick={rotate}
          disabled={busy || !commitment}
          className="mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-metal-200 bg-metal-50 px-4 text-sm font-semibold text-metal-900 shadow-sm transition hover:border-metal-300 hover:bg-metal-100 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/20 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:scale-100"
        >
          {busy ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none" aria-hidden="true" />
          ) : (
            <svg className="h-4 w-4 text-emerald-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
          )}
          {busy ? t("casino.fair.rotating") : t("casino.fair.rotate")}
        </button>
      </div>

      {prev && (
        <div className="border-t border-metal-100 pt-5" aria-live="polite">
          <SectionTitle
            icon={<svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}><path strokeLinecap="round" strokeLinejoin="round" d="M13.5 10.5V6.75a4.5 4.5 0 119 0v3.75M3.75 21.75h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H3.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" /></svg>}
          >
            {t("casino.fair.revealedTitle")}
          </SectionTitle>
          <dl className="space-y-3 text-xs">
            <div>
              <dt className="mb-1.5 font-medium text-metal-600">{t("casino.fair.serverSeed")}</dt>
              <dd><SeedValue value={prev.server_seed} label={t("casino.fair.serverSeed")} {...copyLabels} /></dd>
            </div>
            <div>
              <dt className="mb-1.5 font-medium text-metal-600">{t("casino.fair.hash")}</dt>
              <dd><SeedValue value={prev.server_seed_hash} label={t("casino.fair.hash")} {...copyLabels} /></dd>
            </div>
            <div>
              <dt className="mb-1.5 font-medium text-metal-600">{t("casino.fair.clientSeed")}</dt>
              <dd><SeedValue value={prev.client_seed} label={t("casino.fair.clientSeed")} {...copyLabels} /></dd>
            </div>
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-metal-600">
            {prev.nonce > 0
              ? t("casino.fair.roundsPlayed", { count: prev.nonce, last: prev.nonce - 1 })
              : t("casino.fair.roundsNone")}
          </p>
          {check && (
            <ul className="mt-3 space-y-2">
              <StatusRow ok={check.hashOk}>{check.hashOk ? t("casino.fair.hashOk") : t("casino.fair.hashBad")}</StatusRow>
              {check.checked > 0 && (
                <StatusRow ok={check.matched === check.checked}>{t("casino.fair.verified", { ok: check.matched, total: check.checked })}</StatusRow>
              )}
            </ul>
          )}
        </div>
      )}

      <details className="group rounded-xl border border-metal-100 bg-metal-50/60">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2.5 rounded-xl px-4 text-xs font-semibold text-metal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40 [&::-webkit-details-marker]:hidden">
          <svg className="h-4 w-4 shrink-0 text-emerald-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" /></svg>
          <span className="flex-1">{t("casino.fair.howTitle")}</span>
          <svg className="h-4 w-4 shrink-0 text-metal-500 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" /></svg>
        </summary>
        <ol className="space-y-3 border-t border-metal-100 px-4 py-4 text-xs leading-relaxed text-metal-600">
          {["how1", "how2", "how3", "how4"].map((key: string, i: number) => (
            <li key={key} className="flex gap-3">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[10px] font-bold tabular-nums text-emerald-700 ring-1 ring-inset ring-metal-200" aria-hidden="true">{i + 1}</span>
              <div className="min-w-0 flex-1 pt-px">
                {t(`casino.fair.${key}`)}
                {key === "how4" && (
                  <code className="mt-2 block wrap-break-word rounded-lg bg-white px-3 py-2 font-mono text-[11px] leading-relaxed text-metal-800 ring-1 ring-inset ring-metal-100">{t(`casino.fair.rule.${game}`)}</code>
                )}
              </div>
            </li>
          ))}
        </ol>
      </details>
      </div>
    </section>
  );
}
