"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

function Mono({ children }: { children: string }) {
  return <code className="block break-all rounded-lg bg-metal-50 px-2.5 py-1.5 font-mono text-[11px] leading-relaxed text-metal-800 ring-1 ring-inset ring-metal-100">{children}</code>;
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

  return (
    <div className="card">
      <div className="mb-2 flex items-center gap-2">
        <svg className="h-4 w-4 text-emerald-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
        </svg>
        <h3 className="text-sm font-semibold text-metal-900">{t("casino.fair.title")}</h3>
      </div>
      <p className="mb-4 text-xs leading-relaxed text-metal-600">{t("casino.fair.intro")}</p>

      {error && <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">{error}</div>}

      {commitment ? (
        <dl className="space-y-3 text-xs">
          <div>
            <dt className="mb-1 font-medium text-metal-500">{t("casino.fair.hash")}</dt>
            <dd><Mono>{commitment.server_seed_hash}</Mono></dd>
          </div>
          <div className="grid grid-cols-[1fr_auto] gap-3">
            <div className="min-w-0">
              <dt className="mb-1 font-medium text-metal-500">{t("casino.fair.clientSeed")}</dt>
              <dd><Mono>{commitment.client_seed}</Mono></dd>
            </div>
            <div>
              <dt className="mb-1 font-medium text-metal-500">{t("casino.fair.nonce")}</dt>
              <dd className="py-1.5 text-right font-mono text-sm font-semibold tabular-nums text-metal-900">{commitment.nonce}</dd>
            </div>
          </div>
        </dl>
      ) : (
        <div className="h-24 animate-pulse rounded-lg bg-metal-50" aria-hidden="true" />
      )}

      <div className="mt-4 border-t border-metal-100 pt-4">
        <label htmlFor={`fair-seed-${game}`} className="label">{t("casino.fair.newClientSeed")}</label>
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
          className="mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl border border-metal-200 bg-white px-4 text-sm font-semibold text-metal-800 shadow-sm transition hover:border-metal-300 hover:bg-metal-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-600/20 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? t("casino.fair.rotating") : t("casino.fair.rotate")}
        </button>
      </div>

      {prev && (
        <div className="mt-4 border-t border-metal-100 pt-4" aria-live="polite">
          <h4 className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-metal-500">{t("casino.fair.revealedTitle")}</h4>
          <dl className="space-y-3 text-xs">
            <div>
              <dt className="mb-1 font-medium text-metal-500">{t("casino.fair.serverSeed")}</dt>
              <dd><Mono>{prev.server_seed}</Mono></dd>
            </div>
            <div>
              <dt className="mb-1 font-medium text-metal-500">{t("casino.fair.hash")}</dt>
              <dd><Mono>{prev.server_seed_hash}</Mono></dd>
            </div>
            <div>
              <dt className="mb-1 font-medium text-metal-500">{t("casino.fair.clientSeed")}</dt>
              <dd><Mono>{prev.client_seed}</Mono></dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-metal-600">
            {prev.nonce > 0
              ? t("casino.fair.roundsPlayed", { count: prev.nonce, last: prev.nonce - 1 })
              : t("casino.fair.roundsNone")}
          </p>
          {check && (
            <ul className="mt-3 space-y-1.5 text-xs">
              <li className={`flex items-start gap-2 ${check.hashOk ? "text-emerald-800" : "text-red-700"}`}>
                <span aria-hidden="true">{check.hashOk ? "✓" : "✕"}</span>
                <span>{check.hashOk ? t("casino.fair.hashOk") : t("casino.fair.hashBad")}</span>
              </li>
              {check.checked > 0 && (
                <li className={`flex items-start gap-2 ${check.matched === check.checked ? "text-emerald-800" : "text-red-700"}`}>
                  <span aria-hidden="true">{check.matched === check.checked ? "✓" : "✕"}</span>
                  <span>{t("casino.fair.verified", { ok: check.matched, total: check.checked })}</span>
                </li>
              )}
            </ul>
          )}
        </div>
      )}

      <details className="group mt-4 border-t border-metal-100 pt-4">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-xs font-semibold text-metal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40">
          {t("casino.fair.howTitle")}
          <span className="text-metal-400 transition group-open:rotate-180" aria-hidden="true">▾</span>
        </summary>
        <ol className="mt-2 list-decimal space-y-2 pl-4 text-xs leading-relaxed text-metal-600">
          <li>{t("casino.fair.how1")}</li>
          <li>{t("casino.fair.how2")}</li>
          <li>{t("casino.fair.how3")}</li>
          <li>
            {t("casino.fair.how4")}{" "}
            <span className="font-mono text-[11px] text-metal-800">{t(`casino.fair.rule.${game}`)}</span>
          </li>
        </ol>
      </details>
    </div>
  );
}
