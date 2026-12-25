import type { ReactNode } from "react";
import PaymentLogo, { PAYMENT_METHOD_LABELS, isPaymentMethodCode } from "@/components/brand/PaymentLogo";

export function paymentMethodLabel(code: string | null | undefined): string {
  if (!code) return "—";
  return isPaymentMethodCode(code) ? PAYMENT_METHOD_LABELS[code] : code.replace(/_/g, " ");
}

/**
 * Logo + label for a payment method code. Pass children to replace the label
 * (e.g. with the payout phone number). Unknown/legacy codes render as readable text.
 */
export function PaymentMethodTag({ code, children }: { code: string | null | undefined; children?: ReactNode }) {
  if (typeof code === "string" && isPaymentMethodCode(code)) {
    return (
      <span className="inline-flex items-center gap-2 whitespace-nowrap">
        <PaymentLogo method={code} className="h-6 w-auto" />
        {children}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      {children ?? <span className="text-metal-700 capitalize">{paymentMethodLabel(code)}</span>}
    </span>
  );
}
