import { friendlyError } from "@/lib/friendly-error";

type Translate = (key: string, values?: Record<string, string | number>) => string;

/**
 * friendlyError plus the casino-only messages of 0014 (seed rotation, Money
 * Wheel), whose wording lives in the casino dictionary.
 */
export function casinoError(t: Translate, error: { message?: string | null } | string | null | undefined): string {
  const message = typeof error === "string" ? error : error?.message ?? "";
  if (/daily payout limit/i.test(message)) return t("casino.wheel.dailyCapError");
  if (/invalid client seed/i.test(message)) return t("casino.fair.errorClientSeed");
  return friendlyError(t, error);
}
