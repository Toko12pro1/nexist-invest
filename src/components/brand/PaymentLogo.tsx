export type PaymentMethodCode = "mtn_momo" | "orange_money" | "bank_transfer";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethodCode, string> = {
  mtn_momo: "MTN MoMo",
  orange_money: "Orange Money",
  bank_transfer: "Bank transfer",
};

export function isPaymentMethodCode(value: string): value is PaymentMethodCode {
  return value === "mtn_momo" || value === "orange_money" || value === "bank_transfer";
}

// Operator brand colours, so the method is recognisable at a glance.
const STYLES: Record<PaymentMethodCode, string> = {
  mtn_momo: "bg-[#FFCB05] text-[#1B2128] ring-black/10",
  orange_money: "bg-[#FF7900] text-white ring-black/10",
  bank_transfer: "bg-metal-100 text-metal-700 ring-metal-500/15",
};

/**
 * Names a payment method as a branded chip. Deliberately self-contained (no image
 * files) so a missing asset can never break a deposit or withdrawal screen.
 */
export default function PaymentLogo({
  method,
  className = "h-8 w-auto",
}: {
  method: PaymentMethodCode;
  className?: string;
}) {
  const label = PAYMENT_METHOD_LABELS[method] ?? "Payment method";

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold leading-none ring-1 ${STYLES[method] ?? STYLES.bank_transfer} ${className}`}
      aria-label={label}
    >
      {method === "bank_transfer" ? (
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l9 4.5H3L12 3zM5 10.5v7m4.5-7v7m5-7v7m4.5-7v7M3 21h18" />
        </svg>
      ) : (
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 3h7.5A1.75 1.75 0 0117.5 4.75v14.5A1.75 1.75 0 0115.75 21h-7.5A1.75 1.75 0 016.5 19.25V4.75A1.75 1.75 0 018.25 3zm2 15h3.5" />
        </svg>
      )}
      <span className="whitespace-nowrap">{label}</span>
    </span>
  );
}
