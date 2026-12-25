import type { ReactNode } from "react";
import PaymentLogo, { paymentMethodName, resolveOperator } from "@/components/brand/PaymentLogo";

export function paymentMethodLabel(code: string | null | undefined, operator?: string | null): string {
  if (!code) return "—";
  return paymentMethodName(code, operator);
}

/**
 * Logo + label for a payment method code. Pass children to replace the label
 * (e.g. with the payout phone number). The chip follows the operator (given, or
 * read from the code), so methods added in Admin > Settings get one too; codes
 * with no known operator render as readable text.
 */
export function PaymentMethodTag({
  code,
  operator,
  children,
}: {
  code: string | null | undefined;
  operator?: string | null;
  children?: ReactNode;
}) {
  if (typeof code === "string" && resolveOperator(code, operator)) {
    return (
      <span className="inline-flex items-center gap-2 whitespace-nowrap">
        <PaymentLogo method={code} operator={operator} className="h-6 w-auto" />
        {children}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      {children ?? <span className="text-metal-700 capitalize">{paymentMethodLabel(code, operator)}</span>}
    </span>
  );
}
