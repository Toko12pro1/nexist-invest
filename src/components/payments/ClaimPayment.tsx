"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { useT } from "@/i18n/LanguageProvider";
import { formatMoney } from "@/lib/utils";

/**
 * Step 2 of every deposit: "enter the transaction ID from your SMS".
 *
 * The customer sends Mobile Money to the merchant number (step 1), and the
 * operator texts them a transaction ID. The same payment SMS reaches the
 * owner's phone and is forwarded to /api/sms. The transaction ID is the only
 * link between that payment and this account, so it is required for every
 * deposit. It works in either order: if the SMS has not reached us yet, the
 * claim waits ("pending") and is credited automatically when it arrives.
 *
 * The amount is never asked for: it always comes from the operator's message.
 * A large payment is checked by an admin before it is credited ("review"), and
 * a payment sent from a number registered to another account can only be
 * claimed by that account ("not_owner").
 */

const ERROR_CODES = [
  "missing_id",
  "bad_id",
  "rate_limited",
  "already_used",
  "not_owner",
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
  | { kind: "review" }
  | { kind: "error"; code: ErrorCode };

export default function ClaimPayment({
  step,
  onCredited,
}: {
  /** Shows a numbered step badge next to the title. */
  step?: number;
  /** Called once a payment has been credited to this account. */
  onCredited?: (amountCents: number | null) => void;
} = {}) {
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
        const amountCents = data.amountCents ?? null;
        setState({ kind: "credited", amountCents });
        setTransactionId("");
        onCredited?.(amountCents);
        return;
      }

      setState({ kind: data.status === "review" ? "review" : "pending" });
    } catch {
      setState({ kind: "error", code: "network" });
    }
  }

  const working = state.kind === "working";

  return (
    <div className="l-card p-5 sm:p-6">
      <div className="flex items-start gap-3">
        {step !== undefined && (
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-sm font-semibold text-white"
          >
            {step}
          </span>
        )}
        <div className="min-w-0">
          {/* As a numbered step it is the main path (no phone on the account);
              otherwise it is the "paid from another number" alternative. */}
          <h2 className="text-lg font-semibold text-metal-900">
            {step !== undefined && <span className="sr-only">{t("payments.pay.stepLabel", { n: step })} </span>}
            {t(step !== undefined ? "payments.claim.titleStep" : "payments.claim.title")}
          </h2>
          <p className="mt-1 text-sm text-metal-600">
            {t(step !== undefined ? "payments.claim.introStep" : "payments.claim.intro")}
          </p>
        </div>
      </div>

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

        <button type="submit" className="l-btn-primary mt-4 min-h-12 w-full" disabled={working}>
          {working ? t("payments.claim.submitting") : t("payments.claim.submit")}
        </button>
      </form>

      <p className="mt-3 text-xs leading-relaxed text-metal-500">{t("payments.claim.timing")}</p>

      {state.kind === "credited" && (
        <div
          role="status"
          className="mt-4 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 animate-nx-rise"
        >
          <svg
            className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M4.5 12.75l6 6 9-13.5"
              pathLength={1}
              strokeDasharray={1}
              strokeDashoffset={1}
              style={{ animation: "nx-draw 0.6s cubic-bezier(0.22, 1, 0.36, 1) 0.25s forwards" }}
            />
          </svg>
          <span>
            <span className="font-semibold">
              {state.amountCents !== null
                ? t("payments.claim.creditedAmount", { amount: formatMoney(state.amountCents) })
                : t("payments.claim.creditedNoAmount")}
            </span>{" "}
            {t("payments.claim.creditedHint")}
          </span>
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

      {state.kind === "review" && (
        <div
          role="status"
          className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          {t("payments.claim.review")}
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
