/*
 * Payment method chips, drawn by OPERATOR (payment_methods.operator, 0001), so
 * any method code the admin adds ('orange_money_ci', 'wave_sn', ...) still gets
 * a chip. Callers that only have a code get the operator from its first word.
 */

/** Same list as the payment_methods_operator_check constraint (0001). */
export const PAYMENT_OPERATORS = ["mtn", "orange", "moov", "wave", "free", "airtel", "bank"] as const;
export type PaymentOperator = (typeof PAYMENT_OPERATORS)[number];

export const OPERATOR_LABELS: Record<PaymentOperator, string> = {
  mtn: "MTN MoMo",
  orange: "Orange Money",
  moov: "Moov Money",
  wave: "Wave",
  free: "Free Money",
  airtel: "Airtel Money",
  bank: "Bank transfer",
};

/** The three methods seeded in 0001 (Cameroon). New methods can have any code. */
export type PaymentMethodCode = "mtn_momo" | "orange_money" | "bank_transfer";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethodCode, string> = {
  mtn_momo: "MTN MoMo",
  orange_money: "Orange Money",
  bank_transfer: "Bank transfer",
};

export function isPaymentMethodCode(value: string): value is PaymentMethodCode {
  return value === "mtn_momo" || value === "orange_money" || value === "bank_transfer";
}

export function isPaymentOperator(value: unknown): value is PaymentOperator {
  return typeof value === "string" && (PAYMENT_OPERATORS as readonly string[]).includes(value);
}

/** 'orange_money_ci' -> 'orange', 'bank_transfer' -> 'bank'. Null when the first word is no operator. */
export function operatorFromCode(code: string | null | undefined): PaymentOperator | null {
  const head = (code ?? "").toLowerCase().split("_")[0];
  return isPaymentOperator(head) ? head : null;
}

/** The operator column when present, otherwise guessed from the code. */
export function resolveOperator(code?: string | null, operator?: string | null): PaymentOperator | null {
  return isPaymentOperator(operator) ? operator : operatorFromCode(code);
}

/**
 * Readable name for a method code: the 0001 labels, else the operator name plus
 * the country suffix ('orange_money_ci' -> 'Orange Money CI'), else the code.
 */
export function paymentMethodName(code: string | null | undefined, operator?: string | null): string {
  if (!code) return "";
  if (isPaymentMethodCode(code)) return PAYMENT_METHOD_LABELS[code];
  const op = resolveOperator(code, operator);
  if (!op) return code.replace(/_/g, " ");
  const suffix = /_([a-z]{2})$/.exec(code)?.[1];
  return suffix ? `${OPERATOR_LABELS[op]} ${suffix.toUpperCase()}` : OPERATOR_LABELS[op];
}

// Operator brand colours, so the method is recognisable at a glance. Literal hex text
// colours: in dark mode the palette's "white" becomes the card surface, which would
// turn the chip text dark on blue or red.
const STYLES: Record<PaymentOperator, string> = {
  mtn: "bg-[#FFCB05] text-[#1B2128] ring-black/10",
  orange: "bg-[#FF7900] text-[#FFFFFF] ring-black/10",
  moov: "bg-[#0057A8] text-[#FFFFFF] ring-black/10",
  wave: "bg-[#1DC8F1] text-[#0B1F3A] ring-black/10",
  free: "bg-[#C8102E] text-[#FFFFFF] ring-black/10",
  airtel: "bg-[#E40000] text-[#FFFFFF] ring-black/10",
  bank: "bg-metal-100 text-metal-700 ring-metal-500/15",
};

/**
 * Names a payment method as a branded chip. Deliberately self-contained (no image
 * files) so a missing asset can never break a deposit or withdrawal screen.
 * Pass `operator` when known; otherwise it is read from the code.
 */
export default function PaymentLogo({
  method,
  operator,
  label,
  className = "h-8 w-auto",
}: {
  method?: string | null;
  operator?: string | null;
  /** Overrides the chip text (defaults to the operator name). */
  label?: string;
  className?: string;
}) {
  const op = resolveOperator(method, operator) ?? "bank";
  const text =
    label ?? (method && isPaymentMethodCode(method) ? PAYMENT_METHOD_LABELS[method] : OPERATOR_LABELS[op]);

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold leading-none ring-1 ${STYLES[op]} ${className}`}
      aria-label={text}
    >
      {op === "bank" ? (
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l9 4.5H3L12 3zM5 10.5v7m4.5-7v7m5-7v7m4.5-7v7M3 21h18" />
        </svg>
      ) : (
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 3h7.5A1.75 1.75 0 0117.5 4.75v14.5A1.75 1.75 0 0115.75 21h-7.5A1.75 1.75 0 016.5 19.25V4.75A1.75 1.75 0 018.25 3zm2 15h3.5" />
        </svg>
      )}
      <span className="whitespace-nowrap">{text}</span>
    </span>
  );
}
