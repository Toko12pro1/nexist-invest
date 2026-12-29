import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Manual fallback: the user paid from a number that isn't on their account, so
 * they type the transaction ID from their SMS and we look for it.
 *
 * Called AS THE USER (the cookie-backed client, not the service role) so that
 * `sms_claim_payment`'s `p_user_id = auth.uid()` check and the per-user rate
 * limit actually apply. The user never supplies an amount — the amount is
 * whatever the SMS said.
 *
 * Statuses passed back: credited, already_credited, pending (no SMS yet) and
 * review (a large payment an admin checks before crediting, 0012). A payment
 * sent from a number registered to another account can only be claimed by
 * that account (error not_owner).
 */

type ClaimBody = { transactionId?: unknown };

/**
 * Map a database exception onto a status code and an error code. The client
 * translates the code (payments.claim.errors.*), so no English reaches users.
 */
function mapError(message: string): { status: number; error: string } {
  const text = message.toLowerCase();

  if (text.indexOf("too many attempts") >= 0) return { status: 429, error: "rate_limited" };
  if (text.indexOf("already been used") >= 0) return { status: 409, error: "already_used" };
  if (text.indexOf("frozen") >= 0) return { status: 403, error: "frozen" };
  if (text.indexOf("registered to another account") >= 0) return { status: 403, error: "not_owner" };
  if (text.indexOf("not authorized") >= 0) return { status: 403, error: "forbidden" };
  if (text.indexOf("transaction id") >= 0) return { status: 400, error: "bad_id" };
  return { status: 400, error: "generic" };
}

/** sms_claim_payment's returned refusal codes (0017), with the same answers mapError gives. */
const REFUSALS: Record<string, { status: number; error: string }> = {
  bad_id: { status: 400, error: "bad_id" },
  frozen: { status: 403, error: "frozen" },
  already_used: { status: 409, error: "already_used" },
  not_owner: { status: 403, error: "not_owner" },
};

function mapRefusal(code: string | undefined, message: string): { status: number; error: string } {
  if (code && Object.prototype.hasOwnProperty.call(REFUSALS, code)) return REFUSALS[code];
  return mapError(message);
}

export async function POST(request: Request) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false, error: "sign_in" }, { status: 401 });
  }

  let payload: ClaimBody;
  try {
    payload = (await request.json()) as ClaimBody;
  } catch {
    return NextResponse.json({ ok: false, error: "generic" }, { status: 400 });
  }

  const transactionId = typeof payload.transactionId === "string" ? payload.transactionId.trim() : "";
  if (transactionId === "" || transactionId.length > 64) {
    return NextResponse.json({ ok: false, error: "missing_id" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("sms_claim_payment", {
    p_user_id: user.id,
    p_transaction_id: transactionId,
  });

  if (error) {
    const mapped = mapError(error.message ?? "");
    return NextResponse.json({ ok: false, error: mapped.error }, { status: mapped.status });
  }

  const result = (data ?? {}) as { status?: string; amount_cents?: number; code?: string; error?: string };

  // Since 0017 the expected refusals (already used, not yours, malformed id,
  // frozen) are RETURNED so the attempt counts toward the rate limit. Same
  // answer to the browser as when they were raised.
  if (result.status === "error") {
    const mapped = mapRefusal(result.code, result.error ?? "");
    return NextResponse.json({ ok: false, error: mapped.error }, { status: mapped.status });
  }

  return NextResponse.json({
    ok: true,
    status: result.status ?? "pending",
    amountCents: typeof result.amount_cents === "number" ? result.amount_cents : null,
  });
}
