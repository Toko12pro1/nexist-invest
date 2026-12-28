/**
 * What each row of `feature_flags` (0001) actually does today. Shared by
 * Admin -> Settings and the launch checklist so both say the same thing.
 *
 * Checked against the code (2026-12-26):
 *   - casino_enabled: every casino RPC refuses to play while it is off
 *     (casino_preflight in 0005, the games in 0002 / 0003).
 *   - withdrawals_enabled: request_withdrawal (0002) refuses new requests while
 *     it is off. Approving or paying existing requests is not affected.
 *   - real_money_enabled, maintenance_mode: nothing reads them yet.
 * Update this file when a flag starts (or stops) being enforced.
 */

export type FeatureFlagInfo = {
  label: string;
  /** One sentence: what the switch controls. */
  desc: string;
  /** False when no code reads the flag, so flipping it changes nothing. */
  enforced: boolean;
};

export const FEATURE_FLAGS: Record<string, FeatureFlagInfo> = {
  real_money_enabled: {
    label: "Real Money",
    desc: "Not used by the app yet: switching it changes nothing. Deposits are turned on or off per payment method.",
    enforced: false,
  },
  withdrawals_enabled: {
    label: "Withdrawals",
    desc: "Lets users request withdrawals. While it is off, every new withdrawal request is refused.",
    enforced: true,
  },
  casino_enabled: {
    label: "Casino",
    desc: "Lets users play the casino games. While it is off, every game refuses new rounds.",
    enforced: true,
  },
  maintenance_mode: {
    label: "Maintenance Mode",
    desc: "Not used by the app yet: switching it on shows no banner and blocks nothing.",
    enforced: false,
  },
};

/** Display order: the money flags first, then the side features. */
export const FEATURE_FLAG_ORDER = ["real_money_enabled", "withdrawals_enabled", "casino_enabled", "maintenance_mode"];

export function featureFlagInfo(key: string): FeatureFlagInfo {
  return FEATURE_FLAGS[key] ?? { label: key, desc: "Unknown flag: no code is known to read it.", enforced: false };
}
