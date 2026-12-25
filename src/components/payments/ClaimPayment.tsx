"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { useT } from "@/i18n/LanguageProvider";
import { formatMoney } from "@/lib/utils";

/**
 * "I paid but nothing arrived" — the manual fallback.
 *
 * Most deposits credit themselves: the payment SMS reaches the owner's phone,
 * and if the payer's number is the one on the account the wallet is topped up
 * within seconds. This card is for the other case — someone paid from a
 * friend's phone, or from a second number — where the only link between the
 * payment and the account is the transaction ID printed in their own SMS.
 *
 * The amount is never asked for: it always comes from the operator's message.
 */

const ERROR_CODES = [
  "missing_id",
  "bad_id",
  "rate_limited",
  "already_used",
  "frozen",
  "forbidden",
  "sign_in",
  "generic",
  "network",
] as const;
type ErrorCode = (typeof ERROR_CODES)[number];

function toErrorCode(value: unknown): ErrorCode {
  return ERROR_CODES.find((code: ErrorCode) => code === value) ?? "generic";
}

type ClaimState =
  | { kind: "idle" }
  | { kind: "working" }
  | { kind: "credited"; amountCents: number | null }
  | { kind: "pending" }
  | { kind: "error"; code: ErrorCode };

export default function ClaimPayment() {
  const t = useT();
  const [transactionId, setTransactionId] = useState("");
  const [state, setState] = useState<ClaimState>({ kind: "idle" });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const value = transactionId.trim();
    if (value === "") {
      setState({ kind: "error", code: "missing_id" });
      return;
    }

    setState({ kind: "working" });

    try {
      const response = await fetch("/api/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transactionId: value }),
      });

      const data: { ok?: boolean; status?: string; amountCents?: number | null; error?: string } =
        await response.json().catch(() => ({}));

      if (!response.ok || !data.ok) {
        setState({ kind: "error", code: toErrorCode(data.error) });
        return;
      }

      if (data.status === "credited" || data.status === "already_credited") {
        setState({ kind: "credited", amountCents: data.amountCents ?? null });
        setTransactionId("");
        return;
      }

      setState({ kind: "pending" });
    } catch {
      setState({ kind: "error", code: "network" });
    }
  }

  const working = state.kind === "working";

  return (
    <div className="l-card p-6">
      <h2 className="text-lg font-semibold text-metal-900">{t("payments.claim.title")}</h2>
      <p className="mt-1 text-sm text-metal-600">{t("payments.claim.intro")}</p>

      <form onSubmit={handleSubmit} className="mt-5">
        <label className="l-label" htmlFor="claim-transaction-id">
          {t("payments.claim.label")}
        </label>
        <input
          id="claim-transaction-id"
          name="transactionId"
          type="text"
          className="l-input font-mono"
          placeholder={t("payments.claim.placeholder")}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={64}
          value={transactionId}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            setTransactionId(event.target.value);
            if (state.kind !== "idle" && state.kind !== "working") setState({ kind: "idle" });
          }}
          disabled={working}
          aria-describedby="claim-help"
        />

        <p id="claim-help" className="mt-2 text-xs leading-relaxed text-metal-500">
          <span className="font-medium text-metal-700">MTN MoMo :</span> {t("payments.claim.lookFor")}{" "}
          <span className="font-mono">Transaction ID: 12345678901</span>
          <br />
          <span className="font-medium text-metal-700">Orange Money :</span> {t("payments.claim.lookFor")}{" "}
          <span className="font-mono">ID transaction: PP260101.1200.T00001</span>
        </p>

        <button type="submit" className="l-btn-primary mt-4 w-full" disabled={working}>
          {working ? t("payments.claim.submitting") : t("payments.claim.submit")}
        </button>
      </form>

      {state.kind === "credited" && (
        <div
          role="status"
          className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <span className="font-semibold">
            {state.amountCents !== null
              ? t("payments.claim.creditedAmount", { amount: formatMoney(state.amountCents) })
              : t("payments.claim.creditedNoAmount")}
          </span>{" "}
          {t("payments.claim.refreshHint")}
        </div>
      )}

      {state.kind === "pending" && (
        <div
          role="status"
          className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          {t("payments.claim.pending")}
        </div>
      )}

      {state.kind === "error" && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {t(`payments.claim.errors.${state.code}`)}
        </div>
      )}
    </div>
  );
}
