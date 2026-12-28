/**
 * Turns a Supabase / RPC error into wording the user can read in their language.
 *
 * The money RPCs raise short English sentences (see supabase/migrations/*.sql).
 * Showing them raw would put English, or technical text, in front of a
 * French-speaking investor, so known messages map to `common.serverError.*`
 * and anything else falls back to the generic "something went wrong" line.
 * Keep the patterns in sync when an RPC's `raise exception` text changes.
 */

type Translate = (key: string, values?: Record<string, string | number>) => string;

type Rule = {
  test: RegExp;
  key: string;
  values?: (match: RegExpMatchArray) => Record<string, string | number>;
};

const RULES: Rule[] = [
  { test: /failed to fetch|network ?error|load failed/i, key: "common.error.network" },
  { test: /not authori[sz]ed|jwt expired|invalid jwt|auth session missing/i, key: "common.serverError.notAuthorized" },
  { test: /account (is )?frozen/i, key: "common.serverError.accountFrozen" },
  { test: /insufficient balance/i, key: "common.serverError.insufficientBalance" },
  { test: /too many attempts|rate limit/i, key: "common.serverError.tooManyAttempts" },
  { test: /casino is currently disabled/i, key: "common.serverError.casinoDisabled" },
  { test: /self-excluded/i, key: "common.serverError.selfExcluded" },
  { test: /daily loss limit must be/i, key: "common.serverError.limitRange" },
  { test: /exceed your daily loss limit/i, key: "common.serverError.lossLimit" },
  { test: /game not available/i, key: "common.serverError.gameUnavailable" },
  { test: /(below minimum|above maximum) bet/i, key: "common.serverError.betOutOfRange" },
  { test: /finish your current mines game/i, key: "common.serverError.minesActive" },
  { test: /game already ended|round not found/i, key: "common.serverError.roundEnded" },
  { test: /tile already revealed/i, key: "common.serverError.tileRevealed" },
  { test: /reveal at least one tile/i, key: "common.serverError.revealFirst" },
  { test: /withdrawals are currently disabled/i, key: "common.serverError.withdrawalsDisabled" },
  { test: /choose how you want to receive/i, key: "common.serverError.payoutMethod" },
  { test: /payout method is not available in your country/i, key: "invest.withdrawCountry.serverCountry" },
  { test: /valid phone number to receive/i, key: "common.serverError.payoutNumber" },
  { test: /(below minimum|above maximum) withdrawal/i, key: "common.serverError.withdrawalRange" },
  { test: /withdrawals are not available today/i, key: "common.serverError.withdrawalDay" },
  {
    test: /locked for (\d+) days/i,
    key: "common.serverError.depositLock",
    values: (m: RegExpMatchArray) => ({ days: m[1] }),
  },
  { test: /kyc verification required/i, key: "common.serverError.kycRequired" },
  { test: /already (claimed|completed)/i, key: "common.serverError.alreadyDone" },
  // Rewards (0013): server-side watch time and daily caps.
  { test: /start the video before claiming/i, key: "invest.videos.notStarted" },
  {
    test: /keep watching: (\d+) seconds? left/i,
    key: "invest.videos.tooEarly",
    values: (m: RegExpMatchArray) => ({ seconds: m[1] }),
  },
  {
    test: /daily video reward limit reached: (\d+)/i,
    key: "invest.videos.dailyCap",
    values: (m: RegExpMatchArray) => ({ count: m[1] }),
  },
  {
    test: /daily task reward limit reached: (\d+)/i,
    key: "invest.tasks.dailyCap",
    values: (m: RegExpMatchArray) => ({ count: m[1] }),
  },
  { test: /(video|task|machine) not available/i, key: "common.serverError.itemUnavailable" },
  { test: /self-exclusion must be/i, key: "common.serverError.exclusionDays" },
  { test: /should be different from the old password/i, key: "common.serverError.samePassword" },
];

export function friendlyError(
  t: Translate,
  error: { message?: string | null } | string | null | undefined
): string {
  const message = typeof error === "string" ? error : error?.message ?? "";
  for (const rule of RULES) {
    const match = message.match(rule.test);
    if (match) return t(rule.key, rule.values ? rule.values(match) : undefined);
  }
  return t("common.error.generic");
}
