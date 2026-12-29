-- Payment hardening: fixes from the security review of the money paths.
--
-- 1. AGGREGATE AUTO-CREDIT CAPS (forged SMS). 0012 caps ONE payment at
--    sms_auto_credit_max_cents, but many forged SMS below it were unlimited.
--    Two more admin settings (payment_settings, Admin > Settings):
--      sms_daily_account_cap_cents  default 300 000 FCFA per account per 24 h
--      sms_daily_site_cap_cents     default 2 000 000 FCFA site-wide per 24 h
--    An automatic credit (deposit request, claim-first, transaction-ID claim or
--    request pickup) that would pass either cap is not credited: it is held in
--    'review' with requires_admin = true and a review_reason. Admin credits do
--    not count toward the caps. The customer sees what a large payment already
--    shows ("being checked"); nothing new is asked of them.
--    BALANCE CHAIN. /api/sms now sends the operator's "nouveau solde" (and the
--    fees the SMS prints) and the merchant account the SMS is about (provider +
--    forwarder device + SIM slot). When the previous balance of that account is
--    known, a credit whose new balance <> previous + amount (or amount - fees /
--    the net amount, when the SMS prints them) is held: review_reason
--    'balance_mismatch'. Each payment row says what the check found
--    (balance_check: match / mismatch / no_previous / no_balance = "unverified
--    balance"). Outgoing and other non-credit operator SMS are stored in the new
--    admin-only table sms_messages; 'debit' rows carry their balance, so the
--    chain stays continuous across the owner's own payouts.
-- 2. REJECTED SMS ARE KEPT. Every SMS /api/sms refuses (refund, OTP, outgoing,
--    unknown format, recipient not a merchant number...) is stored in
--    sms_messages with its reason (OTP digits masked). The admin can turn a
--    genuine one into a payment (admin_record_sms_message_as_payment, held for
--    an admin) and credit it as usual, or dismiss it. (The parser fix itself is
--    in src/lib/sms/parsers.)
-- 3. WITHDRAWALS NEED A REAL DEPOSIT FIRST. request_withdrawal (the 0011
--    version, every check kept) refuses an account that has never had an
--    approved deposit (an SMS credit or an approved manual deposit):
--      message 'Make a deposit before your first withdrawal.'  hint 'deposit_required'
-- 4. MONEY STATES ONLY MOVE FORWARD. Triggers on deposits, withdrawals, payouts
--    and payout_batches refuse backward status changes (approved -> pending,
--    rejected -> requested, confirmed -> draft...), changes of amounts, payout
--    number or account after creation, and deleting payouts or batches. A
--    signed-in admin's direct update may only reject a pending deposit; every
--    other status change goes through approve_deposit / review_withdrawal /
--    confirm_payouts, which still work unchanged. The broad "for all" admin
--    policies on payouts and payout_batches become read-only.
-- 5. confirm_payouts refuses a date after today (Africa/Douala).
-- 6. KYC: the threshold is compared with the last 30 days' withdrawals
--    (requested, approved, paid) plus this one, not with this one alone.
-- 8. WITHDRAWAL SCHEDULE (owner request). allowed_weekdays (ISO 1 = Monday ...
--    7 = Sunday) is now read in Cameroon time (Africa/Douala), not UTC, and
--    withdrawal_rules gains optional daily opening hours open_time / close_time
--    (both null = all day), also in Cameroon time. Admin > Withdrawal Rules sets
--    them. Refusals: 'Withdrawals are not available today.' (hint closed_today,
--    the message the app already translates) and 'Withdrawals are open from
--    HH:MI to HH:MI (Cameroon time).' (hint outside_hours). All 7 days stay
--    allowed by default.
-- 7. CLAIM ATTEMPTS COUNT. sms_claim_payment used to RAISE for "already used",
--    "not yours", a malformed id or a frozen account, which rolled back the
--    attempt row, so those attempts never reached the rate limit. They are now
--    returned as {"status":"error","code":...,"error":<the same message>}; the
--    attempt row commits. /api/claim maps them to the same HTTP answers as
--    before. Codes: bad_id, frozen, already_used, not_owner.
--
-- DEPLOY ORDER: deploy the frontend (src/app/api/sms, src/app/api/claim, the
-- admin pages) first, then run this migration. The new /api/claim understands
-- both the old (raised) and new (returned) refusals; the new /api/sms falls back
-- to the 9-argument sms_record_payment while this migration has not run. The
-- other way round, the old /api/claim would show the returned refusals as
-- "pending" until the frontend is deployed. Applies after 0015 and 0016 (it does
-- not touch their tables).
--
-- Every user RPC still checks p_user_id = auth.uid(); admin RPCs check
-- is_admin(); amounts always come from the SMS; every wallet change still goes
-- through sms_credit_payment / approve_deposit / review_withdrawal /
-- confirm_payouts (wallet row locked, ledger written).


-- ============================================================
-- 1. SETTINGS: the daily automatic credit caps
-- ============================================================
alter table public.payment_settings
  add column if not exists sms_daily_account_cap_cents bigint not null default 30000000
    check (sms_daily_account_cap_cents between 0 and 1000000000),
  add column if not exists sms_daily_site_cap_cents bigint not null default 200000000
    check (sms_daily_site_cap_cents between 0 and 100000000000);


create or replace function public.admin_set_sms_daily_caps(
  p_account_fcfa bigint,
  p_site_fcfa bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old record;
begin
  if not public.is_admin() then
    raise exception 'Not authorized.';
  end if;

  if p_account_fcfa is null or p_account_fcfa < 0 or p_account_fcfa > 10000000 then
    raise exception 'Enter a per-account limit between 0 and 10 000 000 FCFA.';
  end if;
  if p_site_fcfa is null or p_site_fcfa < 0 or p_site_fcfa > 1000000000 then
    raise exception 'Enter a site-wide limit between 0 and 1 000 000 000 FCFA.';
  end if;

  select sms_daily_account_cap_cents, sms_daily_site_cap_cents into v_old
    from payment_settings where id for update;

  insert into payment_settings (id, sms_daily_account_cap_cents, sms_daily_site_cap_cents, updated_at, updated_by)
  values (true, p_account_fcfa * 100, p_site_fcfa * 100, now(), auth.uid())
  on conflict (id) do update
    set sms_daily_account_cap_cents = excluded.sms_daily_account_cap_cents,
        sms_daily_site_cap_cents = excluded.sms_daily_site_cap_cents,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;

  insert into audit_logs (admin_id, action, target_table, target_id, reason, before_data, after_data)
  values (auth.uid(), 'set_sms_daily_caps', 'payment_settings', 'sms_daily_caps',
          'Daily automatic SMS credit limits set to ' || p_account_fcfa || ' FCFA per account and '
            || p_site_fcfa || ' FCFA site-wide',
          jsonb_build_object('sms_daily_account_cap_cents', v_old.sms_daily_account_cap_cents,
                             'sms_daily_site_cap_cents', v_old.sms_daily_site_cap_cents),
          jsonb_build_object('sms_daily_account_cap_cents', p_account_fcfa * 100,
                             'sms_daily_site_cap_cents', p_site_fcfa * 100));

  return jsonb_build_object('sms_daily_account_cap_cents', p_account_fcfa * 100,
                            'sms_daily_site_cap_cents', p_site_fcfa * 100);
end;
$$;


-- ============================================================
-- 2. SMS_PAYMENTS: why a payment waits, how it was credited, its balance
-- ============================================================
alter table public.sms_payments
  -- Why the payment waits for an admin (or waited, once credited).
  add column if not exists review_reason text
    check (review_reason is null or review_reason in (
      'above_single_cap', 'daily_account_cap', 'daily_site_cap', 'balance_mismatch',
      'frozen', 'ambiguous', 'stale', 'admin_recorded')),
  -- Which path credited it. 'admin' credits are verified by a person and do not
  -- count toward the daily caps; 'legacy' = credited before this migration.
  add column if not exists credited_via text
    check (credited_via is null or credited_via in ('request', 'claim_first', 'claim', 'pickup', 'admin', 'legacy')),
  -- The account a held payment was matched to (shown to the admin). No foreign
  -- key on purpose: a second one to profiles would make the admin page's
  -- profiles(...) embed ambiguous.
  add column if not exists suggested_user_id uuid,
  -- The operator's "nouveau solde" and printed fees, francs x 100.
  add column if not exists balance_after_cents bigint check (balance_after_cents is null or balance_after_cents >= 0),
  add column if not exists fee_cents bigint check (fee_cents is null or fee_cents >= 0),
  add column if not exists net_amount_cents bigint check (net_amount_cents is null or net_amount_cents >= 0),
  -- The merchant account (provider:device:sim) the balance belongs to.
  add column if not exists balance_key text check (balance_key is null or length(balance_key) <= 200),
  -- match | mismatch | no_previous (first balance seen) | no_balance (the SMS printed none: unverified).
  add column if not exists balance_check text
    check (balance_check is null or balance_check in ('match', 'mismatch', 'no_previous', 'no_balance')),
  add column if not exists balance_expected_cents bigint;

update public.sms_payments p
   set credited_via = case
         when exists (select 1 from public.audit_logs a
                       where a.action = 'sms_payment_admin_credit' and a.target_id = p.id::text) then 'admin'
         else 'legacy' end
 where p.status = 'credited' and p.credited_via is null;

update public.sms_payments
   set review_reason = 'above_single_cap'
 where requires_admin and review_reason is null;

update public.sms_payments set balance_check = 'no_balance' where balance_check is null;

create index if not exists sms_payments_credited_at_idx on public.sms_payments (credited_at)
  where status = 'credited';
create index if not exists sms_payments_balance_chain_idx on public.sms_payments (balance_key, occurred_at, received_at)
  where balance_after_cents is not null;


-- ============================================================
-- 3. SMS_MESSAGES: every forwarded SMS that was not recorded as a payment
-- Admin-only. Written by sms_record_message() (service role, /api/sms).
-- ============================================================
create table if not exists public.sms_messages (
  id uuid primary key default gen_random_uuid(),
  received_at timestamptz not null default now(),
  -- payment_methods code when the sender is a known operator, else null. No
  -- foreign key: a stored refusal must never block deleting a method.
  provider text,
  sms_sender text,
  country_iso text,
  -- debit    money that left (or never reached) the merchant account; part of the balance chain
  -- notice   a balance notice
  -- rejected anything else the server refused
  kind text not null check (kind in ('debit', 'notice', 'rejected')),
  reason text not null check (length(reason) between 1 and 64),
  transaction_id text check (transaction_id is null or length(transaction_id) <= 64),
  amount_cents bigint check (amount_cents is null or amount_cents >= 0),
  fee_cents bigint check (fee_cents is null or fee_cents >= 0),
  balance_after_cents bigint check (balance_after_cents is null or balance_after_cents >= 0),
  balance_key text check (balance_key is null or length(balance_key) <= 200),
  -- For debits: does previous balance - amount (- fees) give this balance?
  balance_check text check (balance_check is null or balance_check in ('match', 'mismatch', 'no_previous', 'unchecked')),
  occurred_at timestamptz,
  raw_body text,
  -- The phone retries until it gets a 2xx: one row per distinct SMS.
  body_hash text not null unique,
  status text not null default 'new' check (status in ('new', 'dismissed', 'recorded')),
  payment_id uuid references public.sms_payments(id),
  note text
);

create index if not exists sms_messages_received_idx on public.sms_messages (received_at desc);
create index if not exists sms_messages_status_idx on public.sms_messages (status, received_at desc);
create index if not exists sms_messages_balance_chain_idx on public.sms_messages (balance_key, occurred_at, received_at)
  where kind = 'debit' and balance_after_cents is not null;

alter table public.sms_messages enable row level security;

drop policy if exists sms_messages_admin_select on public.sms_messages;
create policy sms_messages_admin_select on public.sms_messages for select to authenticated
  using (public.is_admin());

revoke all on public.sms_messages from anon, authenticated;
grant select on public.sms_messages to authenticated;
grant select, insert, update, delete on public.sms_messages to service_role;


-- ============================================================
-- 4. INTERNAL HELPERS
-- ============================================================

-- 91152 -> '911.52 FCFA', 20000000 -> '200000 FCFA' (admin notes only).
create or replace function public.sms_fcfa(p_cents bigint)
returns text
language sql
immutable
set search_path = public
as $$
  select case when p_cents is null then '? FCFA'
              else (p_cents / 100)::text
                   || case when p_cents % 100 <> 0 then '.' || lpad(abs(p_cents % 100)::text, 2, '0') else '' end
                   || ' FCFA' end;
$$;


-- Every known balance of one merchant account: payment SMS (except those an
-- admin rejected as forged) and debit SMS.
create or replace function public.sms_balance_events(
  p_key text,
  p_exclude_payment uuid,
  p_exclude_message uuid
)
returns table (balance_cents bigint, event_at timestamptz, received_at timestamptz)
language sql
security definer
set search_path = public
as $$
  select p.balance_after_cents, coalesce(p.occurred_at, p.received_at), p.received_at
    from sms_payments p
   where p.balance_key = p_key
     and p.balance_after_cents is not null
     and p.status <> 'rejected'
     and p.id is distinct from p_exclude_payment
  union all
  select m.balance_after_cents, coalesce(m.occurred_at, m.received_at), m.received_at
    from sms_messages m
   where m.balance_key = p_key
     and m.kind = 'debit'
     and m.balance_after_cents is not null
     and m.id is distinct from p_exclude_message;
$$;


-- Does p_new_balance follow from the account's previous balance plus one of
-- p_deltas? The previous balance is the latest one strictly before p_at; SMS
-- with the very same time (Orange ids are to the minute) also count, so two
-- payments in one minute are not flagged for arriving in either order.
-- Returns {"check": match|mismatch|no_previous|no_balance, "previous_cents", "expected_cents"}.
-- Callers hold pg_advisory_xact_lock(4018, hashtext(p_key)).
create or replace function public.sms_balance_chain_check(
  p_key text,
  p_at timestamptz,
  p_new_balance bigint,
  p_deltas bigint[],
  p_exclude_payment uuid default null,
  p_exclude_message uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_latest bigint;
  v_candidates bigint[];
  v_prev bigint;
  v_delta bigint;
begin
  if p_new_balance is null then
    return jsonb_build_object('check', 'no_balance');
  end if;
  if p_key is null or p_deltas is null or cardinality(p_deltas) = 0 then
    return jsonb_build_object('check', 'no_previous');
  end if;

  select e.balance_cents into v_latest
    from public.sms_balance_events(p_key, p_exclude_payment, p_exclude_message) e
   where e.event_at < p_at
   order by e.event_at desc, e.received_at desc
   limit 1;

  select coalesce(array_agg(e.balance_cents order by e.received_at desc), '{}') into v_candidates
    from public.sms_balance_events(p_key, p_exclude_payment, p_exclude_message) e
   where e.event_at = p_at;

  if v_latest is not null then
    v_candidates := array_prepend(v_latest, v_candidates);
  end if;

  if cardinality(v_candidates) = 0 then
    return jsonb_build_object('check', 'no_previous');
  end if;

  foreach v_prev in array v_candidates loop
    foreach v_delta in array p_deltas loop
      if v_prev + v_delta = p_new_balance then
        return jsonb_build_object('check', 'match', 'previous_cents', v_prev);
      end if;
    end loop;
  end loop;

  return jsonb_build_object('check', 'mismatch',
                            'previous_cents', v_candidates[1],
                            'expected_cents', v_candidates[1] + p_deltas[1]);
end;
$$;


-- May p_amount_cents be credited to p_user_id automatically? null = yes;
-- otherwise {"reason": daily_account_cap|daily_site_cap, "note": <for the admin>}.
-- Takes a site-wide lock held to the end of the transaction, so two credits
-- running at once cannot both slip under a cap. Lock order everywhere:
-- transaction id (4004) -> payment row -> this lock (4017) -> wallet row.
create or replace function public.sms_auto_credit_hold(p_user_id uuid, p_amount_cents bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_account_cap bigint;
  v_site_cap bigint;
  v_account_total bigint;
  v_site_total bigint;
begin
  perform pg_advisory_xact_lock(4017, 0);

  select sms_daily_account_cap_cents, sms_daily_site_cap_cents into v_account_cap, v_site_cap
    from payment_settings where id;
  v_account_cap := coalesce(v_account_cap, 30000000);
  v_site_cap := coalesce(v_site_cap, 200000000);

  select coalesce(sum(amount_cents), 0) into v_account_total
    from sms_payments
   where matched_user_id = p_user_id
     and status = 'credited'
     and credited_at > now() - interval '24 hours'
     and credited_via is distinct from 'admin';

  if v_account_total + p_amount_cents > v_account_cap then
    return jsonb_build_object(
      'reason', 'daily_account_cap',
      'note', 'Held: automatic credits to this account would pass ' || public.sms_fcfa(v_account_cap)
              || ' in 24 hours (daily per-account limit, Settings). Check the money is on the operator'
              || ' account, then credit it by hand.');
  end if;

  select coalesce(sum(amount_cents), 0) into v_site_total
    from sms_payments
   where status = 'credited'
     and credited_at > now() - interval '24 hours'
     and credited_via is distinct from 'admin';

  if v_site_total + p_amount_cents > v_site_cap then
    return jsonb_build_object(
      'reason', 'daily_site_cap',
      'note', 'Held: automatic credits site-wide would pass ' || public.sms_fcfa(v_site_cap)
              || ' in 24 hours (daily site-wide limit, Settings). Check the money is on the operator'
              || ' account, then credit it by hand.');
  end if;

  return null;
end;
$$;


-- Park a waiting payment for an admin. Neither a claim nor a deposit request
-- can credit it afterwards (requires_admin).
create or replace function public.sms_hold_for_admin(
  p_payment_id uuid,
  p_reason text,
  p_note text,
  p_user_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update sms_payments
     set status = 'review',
         requires_admin = true,
         review_reason = p_reason,
         note = left(p_note, 500),
         suggested_user_id = coalesce(p_user_id, suggested_user_id)
   where id = p_payment_id
     and status in ('unmatched', 'review');
end;
$$;


-- An expected refusal of a claim, returned rather than raised (0017 finding 7).
create or replace function public.sms_claim_refusal(p_code text)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select jsonb_build_object(
    'status', 'error',
    'code', p_code,
    'error', case p_code
      when 'bad_id'       then 'Enter the transaction ID exactly as it appears in your payment SMS.'
      when 'frozen'       then 'Your account is frozen.'
      when 'already_used' then 'This transaction has already been used.'
      when 'not_owner'    then 'Not authorized: this payment was sent from a number registered to another account.'
      else 'This transaction cannot be claimed.' end);
$$;


-- ============================================================
-- 5. RECORD A FORWARDED PAYMENT SMS
-- The 13-argument version is the implementation (/api/sms calls it with the
-- balance facts). The 9-argument version of 0004/0012 keeps its signature and
-- result and records with no balance ("unverified balance").
-- Changes from 0012: the balance chain, review reasons, the daily caps,
-- credited_via.
-- ============================================================
create or replace function public.sms_record_payment(
  p_provider text,
  p_transaction_id text,
  p_amount_cents bigint,
  p_payer_msisdn text,
  p_payer_name text,
  p_recipient_msisdn text,
  p_occurred_at timestamptz,
  p_raw_body text,
  p_sms_sender text,
  p_balance_after_cents bigint,
  p_fee_cents bigint,
  p_net_amount_cents bigint,
  p_balance_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_txn text;
  v_payer text;
  v_payment_id uuid;
  v_existing record;
  v_locked record;
  v_match_count integer := 0;
  v_candidate uuid;
  v_user_id uuid;
  v_request_id uuid;
  v_claim record;
  v_result jsonb;
  v_cap bigint;
  v_key text;
  v_balance bigint;
  v_fee bigint;
  v_net bigint;
  v_deltas bigint[];
  v_chain jsonb;
  v_hold jsonb;
  v_via text;
begin
  -- Only the service role (no end-user identity) or an admin may record payments.
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Not authorized.';
  end if;

  if p_provider is null or not exists (
    select 1 from payment_methods where code = p_provider and operator <> 'bank'
  ) then
    raise exception 'Unknown provider.';
  end if;

  v_txn := public.sms_normalize_txn(p_transaction_id);
  if v_txn is null or length(v_txn) < 4 then
    raise exception 'Missing transaction id.';
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'Invalid amount.';
  end if;

  v_payer := nullif(trim(coalesce(p_payer_msisdn, '')), '');
  -- A parser slip must never drop a payment: an impossible figure is just not used.
  v_balance := case when p_balance_after_cents >= 0 then p_balance_after_cents end;
  v_fee := case when p_fee_cents >= 0 then p_fee_cents end;
  v_net := case when p_net_amount_cents > 0 then p_net_amount_cents end;
  v_key := left(nullif(trim(coalesce(p_balance_key, '')), ''), 200);

  -- Serialise with sms_claim_payment() on this transaction id (see 0004).
  perform pg_advisory_xact_lock(4004, hashtext(v_txn));

  insert into sms_payments (
    provider, transaction_id, amount_cents, payer_msisdn, payer_name,
    recipient_msisdn, occurred_at, raw_body, sms_sender,
    balance_after_cents, fee_cents, net_amount_cents, balance_key
  )
  values (
    p_provider, v_txn, p_amount_cents, v_payer,
    nullif(trim(coalesce(p_payer_name, '')), ''),
    nullif(trim(coalesce(p_recipient_msisdn, '')), ''),
    p_occurred_at, p_raw_body, nullif(trim(coalesce(p_sms_sender, '')), ''),
    v_balance, v_fee, v_net, v_key
  )
  on conflict (provider, transaction_id) do nothing
  returning id into v_payment_id;

  if v_payment_id is null then
    select id, status, matched_user_id into v_existing
      from sms_payments
     where provider = p_provider and transaction_id = v_txn;

    return jsonb_build_object(
      'status', 'duplicate',
      'payment_id', v_existing.id,
      'payment_status', v_existing.status
    );
  end if;

  -- ---- (A) the balance chain -------------------------------------------------
  -- Previous balance + amount must give the balance this SMS prints. Fees and
  -- the net amount are allowed for only when the SMS shows them.
  if v_balance is not null and v_key is not null then
    perform pg_advisory_xact_lock(4018, hashtext(v_key));
  end if;

  v_deltas := array[p_amount_cents];
  if coalesce(v_fee, 0) > 0 then
    v_deltas := v_deltas || (p_amount_cents - v_fee);
  end if;
  if v_net is not null and v_net <> p_amount_cents then
    v_deltas := v_deltas || v_net;
  end if;

  v_chain := public.sms_balance_chain_check(
    v_key, coalesce(p_occurred_at, now()), v_balance, v_deltas, v_payment_id, null);

  update sms_payments
     set balance_check = v_chain->>'check',
         balance_expected_cents = (v_chain->>'expected_cents')::bigint
   where id = v_payment_id;

  if v_chain->>'check' = 'mismatch' then
    perform public.sms_hold_for_admin(
      v_payment_id, 'balance_mismatch',
      'Balance does not add up: the previous SMS left ' || public.sms_fcfa((v_chain->>'previous_cents')::bigint)
        || ', plus ' || public.sms_fcfa(p_amount_cents) || ' makes ' || public.sms_fcfa((v_chain->>'expected_cents')::bigint)
        || ', but this SMS says ' || public.sms_fcfa(v_balance) || '. It may be forged, or an SMS was missed.'
        || ' Check the operator account before crediting.');
    return jsonb_build_object('status', 'review', 'payment_id', v_payment_id);
  end if;

  -- ---- (B) above the per-payment limit (0012): an admin decides --------------
  select sms_auto_credit_max_cents into v_cap from payment_settings where id;
  v_cap := coalesce(v_cap, 20000000);

  if p_amount_cents > v_cap then
    update sms_payments
       set status = 'review',
           requires_admin = true,
           review_reason = 'above_single_cap',
           note = 'Above the automatic credit limit of ' || (v_cap / 100)
                  || ' FCFA. Check the money is on the operator account, then credit it by hand.'
     where id = v_payment_id;
    return jsonb_build_object('status', 'review', 'payment_id', v_payment_id);
  end if;

  -- ---- (C) settle: who does this money belong to? (as 0012) ------------------
  if v_payer is not null then
    select count(*) into v_match_count from profiles where phone = v_payer;

    if v_match_count > 1 then
      update sms_payments
         set status = 'review',
             review_reason = 'ambiguous',
             note = 'Several accounts use this phone number - match by hand.'
       where id = v_payment_id;
      return jsonb_build_object('status', 'review', 'payment_id', v_payment_id);
    end if;

    if v_match_count = 1 then
      select id into v_candidate from profiles where phone = v_payer;

      select id into v_request_id
        from sms_deposit_requests
       where user_id = v_candidate
         and provider = p_provider
         and status = 'open'
         and expires_at > now()
         and (payer_msisdn is null or payer_msisdn = v_payer)
       order by created_at desc
       limit 1
       for update;

      if v_request_id is not null then
        v_user_id := v_candidate;
        v_via := 'request';
      end if;
    else
      select count(*) into v_match_count
        from sms_deposit_requests
       where payer_msisdn = v_payer
         and provider = p_provider
         and amount_cents = p_amount_cents
         and status = 'open'
         and expires_at > now();

      if v_match_count > 1 then
        update sms_payments
           set status = 'review',
               review_reason = 'ambiguous',
               note = 'Several deposit requests name this payer number and amount - match by hand.'
         where id = v_payment_id;
        return jsonb_build_object('status', 'review', 'payment_id', v_payment_id);
      end if;

      if v_match_count = 1 then
        select id, user_id into v_request_id, v_user_id
          from sms_deposit_requests
         where payer_msisdn = v_payer
           and provider = p_provider
           and amount_cents = p_amount_cents
           and status = 'open'
           and expires_at > now()
         for update;
        v_via := 'request';
      end if;
    end if;
  end if;

  -- Claim-first order: only an unexpired claim, and - when the payer number is
  -- registered - only that account's own claim.
  if v_user_id is null then
    select * into v_claim
      from sms_claims
     where transaction_id = v_txn
       and status = 'pending'
       and expires_at > now()
       and (v_candidate is null or user_id = v_candidate)
     order by created_at asc
     limit 1;

    if found then
      v_user_id := v_claim.user_id;
      v_via := 'claim_first';
    end if;
  end if;

  if v_user_id is null then
    return jsonb_build_object('status', 'unmatched', 'payment_id', v_payment_id);
  end if;

  if exists (select 1 from profiles where id = v_user_id and frozen) then
    update sms_payments
       set status = 'review',
           review_reason = 'frozen',
           suggested_user_id = v_user_id,
           note = 'Matched account is frozen - review before crediting.'
     where id = v_payment_id;
    return jsonb_build_object('status', 'review', 'payment_id', v_payment_id);
  end if;

  select * into v_locked from sms_payments where id = v_payment_id for update;
  if v_locked.status <> 'unmatched' then
    return jsonb_build_object('status', v_locked.status, 'payment_id', v_payment_id);
  end if;

  -- ---- (D) the daily caps ----------------------------------------------------
  v_hold := public.sms_auto_credit_hold(v_user_id, p_amount_cents);
  if v_hold is not null then
    perform public.sms_hold_for_admin(v_payment_id, v_hold->>'reason', v_hold->>'note', v_user_id);
    return jsonb_build_object('status', 'review', 'payment_id', v_payment_id);
  end if;

  v_result := public.sms_credit_payment(v_payment_id, v_user_id);

  if v_result->>'status' = 'credited' then
    update sms_payments set credited_via = v_via where id = v_payment_id;
    perform public.sms_fulfil_deposit_request(v_user_id, p_provider, v_payment_id, p_amount_cents, v_request_id);
  end if;

  return v_result;
end;
$$;


-- The 0004/0012 signature: same arguments, same result, no balance facts.
create or replace function public.sms_record_payment(
  p_provider text,
  p_transaction_id text,
  p_amount_cents bigint,
  p_payer_msisdn text,
  p_payer_name text,
  p_recipient_msisdn text,
  p_occurred_at timestamptz,
  p_raw_body text,
  p_sms_sender text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  return public.sms_record_payment(
    p_provider, p_transaction_id, p_amount_cents, p_payer_msisdn, p_payer_name,
    p_recipient_msisdn, p_occurred_at, p_raw_body, p_sms_sender,
    null::bigint, null::bigint, null::bigint, null::text);
end;
$$;


-- ============================================================
-- 6. CLAIM A PAYMENT BY TRANSACTION ID (replaces 0012; same signature)
-- The customer still types only the transaction id. Changes:
--   * expected refusals are returned, not raised, so the attempt row commits
--     and counts toward the 10-per-hour limit;
--   * a credit that would pass a daily cap is held for an admin: the claim is
--     noted and {"status":"review"} comes back, as for a large payment.
-- ============================================================
create or replace function public.sms_claim_payment(
  p_user_id uuid,
  p_transaction_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_txn text;
  v_attempts integer;
  v_attempt_id bigint;
  v_candidate_id uuid;
  v_payment record;
  v_profile record;
  v_other_user uuid;
  v_result jsonb;
  v_hold jsonb;
begin
  if p_user_id is distinct from auth.uid() then
    raise exception 'Not authorized.';
  end if;

  -- One claim at a time per user (see 0004).
  perform pg_advisory_xact_lock(4005, hashtext(p_user_id::text));

  -- Rate limit: at most 10 claim attempts per user per hour.
  select count(*) into v_attempts
    from sms_claim_attempts
   where user_id = p_user_id and created_at > now() - interval '1 hour';

  if v_attempts >= 10 then
    raise exception 'Too many attempts. Please wait and try again.';
  end if;

  v_txn := public.sms_normalize_txn(p_transaction_id);

  -- Logged first; every outcome below except an impossible one returns
  -- normally, so this row commits and counts toward the limit.
  insert into sms_claim_attempts (user_id, transaction_id, succeeded)
  values (p_user_id, left(v_txn, 64), false)
  returning id into v_attempt_id;

  if v_txn is null or length(v_txn) < 6 then
    return public.sms_claim_refusal('bad_id');
  end if;

  select id, phone, frozen into v_profile from profiles where id = p_user_id;
  if coalesce(v_profile.frozen, false) then
    return public.sms_claim_refusal('frozen');
  end if;

  -- Same lock as sms_record_payment().
  perform pg_advisory_xact_lock(4004, hashtext(v_txn));

  update sms_claims
     set status = 'expired'
   where transaction_id = v_txn and status = 'pending' and expires_at <= now();

  select id into v_candidate_id
    from sms_payments
   where transaction_id = v_txn
   order by (status in ('unmatched', 'review')) desc, received_at asc
   limit 1;

  if v_candidate_id is not null then
    -- LOCK FIRST, then read the status, then decide.
    select * into v_payment from sms_payments where id = v_candidate_id for update;

    if v_payment.status = 'credited' then
      if v_payment.matched_user_id = p_user_id then
        update sms_claim_attempts set succeeded = true where id = v_attempt_id;
        return jsonb_build_object(
          'status', 'already_credited',
          'amount_cents', v_payment.amount_cents
        );
      end if;
      return public.sms_claim_refusal('already_used');
    end if;

    if v_payment.status = 'rejected' then
      return public.sms_claim_refusal('already_used');
    end if;

    -- Money from a registered number belongs to that account only.
    if v_payment.payer_msisdn is not null
       and v_profile.phone is distinct from v_payment.payer_msisdn
       and exists (select 1 from profiles where phone = v_payment.payer_msisdn) then
      return public.sms_claim_refusal('not_owner');
    end if;

    -- Held for an admin: note the claim, credit nothing.
    if v_payment.requires_admin then
      insert into sms_claims (user_id, transaction_id, status, expires_at)
      values (p_user_id, v_txn, 'pending', now() + interval '24 hours')
      on conflict (user_id, transaction_id) do update
        set status = 'pending', expires_at = excluded.expires_at
        where sms_claims.status <> 'matched';
      return jsonb_build_object('status', 'review', 'transaction_id', v_txn);
    end if;

    -- Over a daily cap: hold it for an admin and note the claim, the same way.
    v_hold := public.sms_auto_credit_hold(p_user_id, v_payment.amount_cents);
    if v_hold is not null then
      perform public.sms_hold_for_admin(v_payment.id, v_hold->>'reason', v_hold->>'note', p_user_id);
      insert into sms_claims (user_id, transaction_id, status, expires_at)
      values (p_user_id, v_txn, 'pending', now() + interval '24 hours')
      on conflict (user_id, transaction_id) do update
        set status = 'pending', expires_at = excluded.expires_at
        where sms_claims.status <> 'matched';
      return jsonb_build_object('status', 'review', 'transaction_id', v_txn);
    end if;

    -- 'review' (stale) is still claimable; back to 'unmatched' under the lock.
    if v_payment.status = 'review' then
      update sms_payments set status = 'unmatched' where id = v_payment.id;
    end if;

    v_result := public.sms_credit_payment(v_payment.id, p_user_id);

    if v_result->>'status' <> 'credited' then
      -- Cannot happen while we hold the row lock; roll everything back.
      raise exception 'This transaction has already been used.';
    end if;

    update sms_payments set credited_via = 'claim' where id = v_payment.id;

    perform public.sms_fulfil_deposit_request(
      p_user_id, v_payment.provider, v_payment.id, (v_result->>'amount_cents')::bigint, null);

    update sms_claim_attempts set succeeded = true where id = v_attempt_id;

    return jsonb_build_object(
      'status', 'credited',
      'amount_cents', (v_result->>'amount_cents')::bigint,
      'balance_after_cents', (v_result->>'balance_after_cents')::bigint
    );
  end if;

  -- No SMS yet. Don't let a second account squat on an id somebody is already
  -- waiting on (expired claims do not count).
  select user_id into v_other_user
    from sms_claims
   where transaction_id = v_txn and status = 'pending' and expires_at > now()
     and user_id <> p_user_id
   limit 1;

  if v_other_user is not null then
    return public.sms_claim_refusal('already_used');
  end if;

  insert into sms_claims (user_id, transaction_id, status, expires_at)
  values (p_user_id, v_txn, 'pending', now() + interval '24 hours')
  on conflict (user_id, transaction_id) do update
    set status = case when sms_claims.status = 'matched' then 'matched' else 'pending' end,
        expires_at = case when sms_claims.status = 'matched' then sms_claims.expires_at
                          else excluded.expires_at end;

  return jsonb_build_object('status', 'pending', 'transaction_id', v_txn);
end;
$$;


-- ============================================================
-- 7. OPEN A DEPOSIT REQUEST (replaces 0004; same signature and results)
-- Change: the "paid first, request second" pickup locks the payment row, then
-- applies the daily caps; a held payment waits for an admin and the request
-- simply stays open.
-- ============================================================
create or replace function public.sms_open_deposit_request(
  p_user_id uuid,
  p_provider text,
  p_amount_cents bigint,
  p_payer_msisdn text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_method record;
  v_profile record;
  v_recent integer;
  v_payer text;
  v_other boolean := false;
  v_request_id uuid;
  v_expires_at timestamptz;
  v_payment_id uuid;
  v_payment record;
  v_hold jsonb;
  v_result jsonb;
begin
  if p_user_id is distinct from auth.uid() then
    raise exception 'Not authorized.';
  end if;

  if p_provider is null then
    raise exception 'Unknown provider.';
  end if;
  select operator, deposits_enabled into v_method from payment_methods where code = p_provider;
  if not found then
    raise exception 'Unknown provider.';
  end if;
  if v_method.operator = 'bank' then
    raise exception 'Unknown provider.';
  end if;
  if not v_method.deposits_enabled then
    raise exception 'Deposits by this method are turned off.';
  end if;

  -- 500 to 10 000 000 FCFA.
  if p_amount_cents is null or p_amount_cents < 50000 or p_amount_cents > 1000000000 then
    raise exception 'Invalid amount.';
  end if;

  perform pg_advisory_xact_lock(4005, hashtext(p_user_id::text));

  select id, phone, frozen into v_profile from profiles where id = p_user_id;
  if not found then
    raise exception 'Profile not found.';
  end if;
  if v_profile.frozen then
    raise exception 'Your account is frozen.';
  end if;

  v_payer := nullif(trim(coalesce(p_payer_msisdn, '')), '');
  if v_payer is not null and v_payer = v_profile.phone then
    v_payer := null;
  end if;

  if v_payer is not null then
    if v_payer !~ '^\+[0-9]{8,15}$' then
      raise exception 'Invalid payer number.';
    end if;
    if exists (select 1 from profiles where phone = v_payer and id <> p_user_id) then
      raise exception 'Payments from this number need the transaction ID.';
    end if;
    v_other := true;
  elsif coalesce(v_profile.phone, '') = '' then
    raise exception 'Add your phone number to your profile first.';
  end if;

  select count(*) into v_recent
    from sms_deposit_requests
   where user_id = p_user_id and created_at > now() - interval '1 hour';
  if v_recent >= 20 then
    raise exception 'Too many attempts. Please wait and try again.';
  end if;

  update sms_deposit_requests set status = 'expired'
   where user_id = p_user_id and status = 'open';

  insert into sms_deposit_requests (user_id, provider, amount_cents, payer_msisdn)
  values (p_user_id, p_provider, p_amount_cents, v_payer)
  returning id, expires_at into v_request_id, v_expires_at;

  if v_other
     or (select count(*) from profiles where phone = v_profile.phone) = 1 then
    select id into v_payment_id
      from sms_payments
     where payer_msisdn = coalesce(v_payer, v_profile.phone)
       and provider = p_provider
       and status = 'unmatched'
       and received_at > now() - interval '30 minutes'
       and (not v_other or amount_cents = p_amount_cents)
     order by received_at asc
     limit 1;

    if v_payment_id is not null then
      -- Payment row first, then the cap lock (same order as every other path).
      select * into v_payment from sms_payments where id = v_payment_id for update;

      if v_payment.status = 'unmatched' and not v_payment.requires_admin then
        v_hold := public.sms_auto_credit_hold(p_user_id, v_payment.amount_cents);
        if v_hold is not null then
          perform public.sms_hold_for_admin(v_payment_id, v_hold->>'reason', v_hold->>'note', p_user_id);
        else
          v_result := public.sms_credit_payment(v_payment_id, p_user_id);
          if v_result->>'status' = 'credited' then
            update sms_payments set credited_via = 'pickup' where id = v_payment_id;
            perform public.sms_fulfil_deposit_request(
              p_user_id, p_provider, v_payment_id, (v_result->>'amount_cents')::bigint, v_request_id);
            return jsonb_build_object(
              'request_id', v_request_id,
              'status', 'fulfilled',
              'credited_amount_cents', (v_result->>'amount_cents')::bigint,
              'expires_at', v_expires_at
            );
          end if;
        end if;
      end if;
    end if;
  end if;

  return jsonb_build_object('request_id', v_request_id, 'status', 'open', 'expires_at', v_expires_at);
end;
$$;


-- ============================================================
-- 8. FLAG STALE PAYMENTS (replaces 0012; same signature and result)
-- Only adds review_reason = 'stale'.
-- ============================================================
create or replace function public.sms_flag_stale_payments(p_minutes int default 30)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Not authorized.';
  end if;

  update sms_claims set status = 'expired'
   where status = 'pending' and expires_at <= now();

  update sms_payments
     set status = 'review',
         review_reason = coalesce(review_reason, 'stale'),
         note = coalesce(nullif(note, ''), 'No matching account after '
                || greatest(coalesce(p_minutes, 30), 0) || ' minutes.')
   where status = 'unmatched'
     and received_at < now() - make_interval(mins => greatest(coalesce(p_minutes, 30), 0));

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;


-- ============================================================
-- 9. ADMIN: CREDIT A WAITING PAYMENT (replaces 0012; same signature)
-- Only adds credited_via = 'admin', so it does not count toward the caps.
-- ============================================================
create or replace function public.admin_credit_sms_payment(
  p_payment_id uuid,
  p_user_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_txn text;
  v_payment record;
  v_profile record;
  v_reason text;
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'Not authorized.';
  end if;

  select transaction_id into v_txn from sms_payments where id = p_payment_id;
  if not found then
    raise exception 'Payment not found.';
  end if;

  perform pg_advisory_xact_lock(4004, hashtext(v_txn));
  select * into v_payment from sms_payments where id = p_payment_id for update;

  if v_payment.status = 'credited' then
    raise exception 'This payment has already been credited.';
  end if;
  if v_payment.status = 'rejected' then
    raise exception 'This payment was rejected and cannot be credited.';
  end if;

  select id, frozen into v_profile from profiles where id = p_user_id;
  if not found then
    raise exception 'User not found.';
  end if;
  if v_profile.frozen then
    raise exception 'This account is frozen. Unfreeze it before crediting.';
  end if;

  v_reason := nullif(trim(coalesce(p_reason, '')), '');

  if v_payment.status = 'review' then
    update sms_payments set status = 'unmatched' where id = p_payment_id;
  end if;

  v_result := public.sms_credit_payment(p_payment_id, p_user_id);
  if v_result->>'status' <> 'credited' then
    raise exception 'This payment could not be credited.';
  end if;

  perform public.sms_fulfil_deposit_request(
    p_user_id, v_payment.provider, p_payment_id, v_payment.amount_cents, null);

  update sms_payments
     set note = left('Credited by an admin' || coalesce(': ' || v_reason, '.'), 500),
         credited_via = 'admin'
   where id = p_payment_id;

  insert into audit_logs (admin_id, action, target_table, target_id, reason, before_data, after_data)
  values (auth.uid(), 'sms_payment_admin_credit', 'sms_payments', p_payment_id::text,
          coalesce(v_reason, 'Credited by hand') || ' (' || v_payment.amount_cents || ' cents, '
            || v_payment.provider || ' transaction ' || v_payment.transaction_id || ')',
          jsonb_build_object('status', v_payment.status,
                             'requires_admin', v_payment.requires_admin,
                             'review_reason', v_payment.review_reason,
                             'balance_check', v_payment.balance_check,
                             'note', v_payment.note),
          jsonb_build_object('user_id', p_user_id,
                             'amount_cents', v_payment.amount_cents,
                             'deposit_id', v_result->'deposit_id',
                             'balance_after_cents', v_result->'balance_after_cents'));

  return v_result;
end;
$$;


-- ============================================================
-- 10. STORE AN SMS THAT WAS NOT RECORDED AS A PAYMENT (service role, /api/sms)
-- Idempotent on the SMS text: the phone's retries store it once. OTP digits
-- are masked before anything is stored or hashed.
-- ============================================================
create or replace function public.sms_record_message(
  p_provider text,
  p_sms_sender text,
  p_country_iso text,
  p_kind text,
  p_reason text,
  p_transaction_id text,
  p_amount_cents bigint,
  p_fee_cents bigint,
  p_balance_after_cents bigint,
  p_balance_key text,
  p_occurred_at timestamptz,
  p_raw_body text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_provider text;
  v_reason text;
  v_body text;
  v_sender text;
  v_hash text;
  v_key text;
  v_amount bigint;
  v_fee bigint;
  v_balance bigint;
  v_deltas bigint[];
  v_check text;
  v_id uuid;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Not authorized.';
  end if;

  if p_kind is null or p_kind not in ('debit', 'notice', 'rejected') then
    raise exception 'Unknown kind.';
  end if;

  v_reason := coalesce(left(nullif(trim(coalesce(p_reason, '')), ''), 64), 'unknown');
  v_provider := (select code from payment_methods where code = p_provider);
  v_sender := left(nullif(trim(coalesce(p_sms_sender, '')), ''), 64);
  v_body := left(coalesce(p_raw_body, ''), 2000);
  if v_reason = 'otp_code' then
    -- A one-time code must not sit in the database, nor be guessable from a hash.
    v_body := regexp_replace(v_body, '[0-9]{4,}', '****', 'g');
  end if;
  v_hash := md5(coalesce(v_sender, '') || E'\n' || v_body);

  v_amount := case when p_amount_cents >= 0 then p_amount_cents end;
  v_fee := case when p_fee_cents >= 0 then p_fee_cents end;
  v_balance := case when p_balance_after_cents >= 0 then p_balance_after_cents end;
  -- A balance only means something on a known operator's account.
  v_key := case when v_provider is not null then left(nullif(trim(coalesce(p_balance_key, '')), ''), 200) end;

  if p_kind = 'debit' and v_balance is not null and v_key is not null then
    perform pg_advisory_xact_lock(4018, hashtext(v_key));
    if v_amount is null then
      v_check := 'unchecked';
    else
      v_deltas := array[-v_amount];
      if coalesce(v_fee, 0) > 0 then
        v_deltas := v_deltas || -(v_amount + v_fee);
      end if;
      v_check := public.sms_balance_chain_check(
        v_key, coalesce(p_occurred_at, now()), v_balance, v_deltas, null, null)->>'check';
    end if;
  end if;

  insert into sms_messages (
    provider, sms_sender, country_iso, kind, reason, transaction_id, amount_cents, fee_cents,
    balance_after_cents, balance_key, balance_check, occurred_at, raw_body, body_hash
  )
  values (
    v_provider, v_sender, left(nullif(upper(trim(coalesce(p_country_iso, ''))), ''), 2), p_kind, v_reason,
    left(public.sms_normalize_txn(p_transaction_id), 64), v_amount, v_fee,
    v_balance, v_key, v_check, p_occurred_at, v_body, v_hash
  )
  on conflict (body_hash) do nothing
  returning id into v_id;

  if v_id is null then
    return jsonb_build_object('status', 'duplicate');
  end if;

  return jsonb_build_object('status', 'stored', 'message_id', v_id, 'kind', p_kind, 'balance_check', v_check);
end;
$$;


-- ============================================================
-- 11. ADMIN: TURN A STORED SMS INTO A PAYMENT, OR DISMISS IT
-- A genuine payment the parser refused (an unusual format, say) becomes an
-- sms_payments row held for an admin; it is then credited with the usual
-- Credit... button (admin_credit_sms_payment), so a transaction id is still
-- credited at most once.
-- ============================================================
create or replace function public.admin_record_sms_message_as_payment(
  p_message_id uuid,
  p_provider text,
  p_transaction_id text,
  p_amount_fcfa bigint,
  p_payer_msisdn text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_message record;
  v_txn text;
  v_payer text;
  v_payment_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Not authorized.';
  end if;

  select * into v_message from sms_messages where id = p_message_id for update;
  if not found then
    raise exception 'Message not found.';
  end if;
  if v_message.status = 'recorded' then
    raise exception 'This SMS has already been recorded as a payment.';
  end if;

  if p_provider is null or not exists (
    select 1 from payment_methods where code = p_provider and operator <> 'bank'
  ) then
    raise exception 'Choose the Mobile Money operator.';
  end if;

  v_txn := public.sms_normalize_txn(p_transaction_id);
  if v_txn is null or length(v_txn) < 4 or length(v_txn) > 64 then
    raise exception 'Enter the transaction ID printed in the SMS.';
  end if;

  if p_amount_fcfa is null or p_amount_fcfa <= 0 or p_amount_fcfa > 10000000 then
    raise exception 'Enter the amount in the SMS, in FCFA.';
  end if;

  v_payer := nullif(trim(coalesce(p_payer_msisdn, '')), '');
  if v_payer is not null and v_payer !~ '^\+[0-9]{8,15}$' then
    raise exception 'Enter the payer number in international format, e.g. +237690000001.';
  end if;

  perform pg_advisory_xact_lock(4004, hashtext(v_txn));

  insert into sms_payments (
    provider, transaction_id, amount_cents, payer_msisdn, occurred_at, raw_body, sms_sender,
    status, requires_admin, review_reason, note, balance_after_cents, balance_key
  )
  values (
    p_provider, v_txn, p_amount_fcfa * 100, v_payer, v_message.occurred_at, v_message.raw_body,
    v_message.sms_sender, 'review', true, 'admin_recorded',
    left('Recorded by an admin from an SMS the server refused (' || v_message.reason
         || '). Credit it to the right account.', 500),
    v_message.balance_after_cents, v_message.balance_key
  )
  on conflict (provider, transaction_id) do nothing
  returning id into v_payment_id;

  if v_payment_id is null then
    raise exception 'This transaction ID is already recorded. Find it in the payments list.';
  end if;

  update sms_messages
     set status = 'recorded', payment_id = v_payment_id
   where id = p_message_id;

  insert into audit_logs (admin_id, action, target_table, target_id, reason, after_data)
  values (auth.uid(), 'sms_message_recorded', 'sms_messages', p_message_id::text,
          'Recorded as ' || p_provider || ' transaction ' || v_txn || ' for ' || p_amount_fcfa || ' FCFA',
          jsonb_build_object('payment_id', v_payment_id, 'amount_cents', p_amount_fcfa * 100,
                             'transaction_id', v_txn, 'payer_msisdn', v_payer));

  return jsonb_build_object('status', 'review', 'payment_id', v_payment_id);
end;
$$;


create or replace function public.admin_dismiss_sms_message(
  p_message_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_message record;
begin
  if not public.is_admin() then
    raise exception 'Not authorized.';
  end if;

  select * into v_message from sms_messages where id = p_message_id for update;
  if not found then
    raise exception 'Message not found.';
  end if;
  if v_message.status <> 'new' then
    raise exception 'Only a new message can be dismissed.';
  end if;

  update sms_messages
     set status = 'dismissed',
         note = left(nullif(trim(coalesce(p_reason, '')), ''), 300)
   where id = p_message_id;

  insert into audit_logs (admin_id, action, target_table, target_id, reason)
  values (auth.uid(), 'sms_message_dismissed', 'sms_messages', p_message_id::text,
          coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Dismissed'));

  return jsonb_build_object('status', 'dismissed', 'message_id', p_message_id);
end;
$$;


-- ============================================================
-- 12a. WITHDRAWAL OPENING HOURS (Cameroon time). Both null = all day.
-- close_time may be 24:00 (until midnight). Admins write withdrawal_rules
-- directly, as before (policy withdrawal_rules_admin_write, 0001).
-- ============================================================
alter table public.withdrawal_rules
  add column if not exists open_time time,
  add column if not exists close_time time;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'withdrawal_rules_hours_check') then
    alter table public.withdrawal_rules add constraint withdrawal_rules_hours_check
      check ((open_time is null and close_time is null)
             or (open_time is not null and close_time is not null and open_time < close_time));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'withdrawal_rules_weekdays_check') then
    alter table public.withdrawal_rules add constraint withdrawal_rules_weekdays_check
      check (allowed_weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]);
  end if;
end $$;


-- ============================================================
-- 12. REQUEST WITHDRAWAL (replaces 0011; same signature)
-- The 0011 version with every check kept, plus:
--   * the weekday is Cameroon's (it was UTC's), and the optional opening hours
--     are enforced, both in Africa/Douala time;
--   * an account that never had an approved deposit is refused
--     ('Make a deposit before your first withdrawal.', hint 'deposit_required');
--   * the KYC threshold is compared with the last 30 days' withdrawals
--     (requested, approved, paid) plus this one. The wallet row is locked
--     before that total is read, so two requests cannot both slip under it.
-- ============================================================
create or replace function public.request_withdrawal(
  p_user_id uuid,
  p_amount_cents bigint,
  p_fee_cents bigint default null,  -- ignored; fee computed server-side
  p_promo_code text default null,
  p_payout_method text default null,
  p_payout_account text default null  -- E.164 number; defaults to the account's phone
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rules record;
  v_profile record;
  v_promo record;
  v_fee bigint;
  v_balance bigint;
  v_new_balance bigint;
  v_withdrawal_id uuid;
  v_promo_id uuid := null;
  v_payout_account text;
  v_recent_cents bigint;
  v_local timestamp := now() at time zone 'Africa/Douala';
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  if not exists (select 1 from feature_flags where key = 'withdrawals_enabled' and enabled) then
    raise exception 'Withdrawals are currently disabled.';
  end if;

  select * into v_rules from withdrawal_rules where id = 1;
  select * into v_profile from profiles where id = p_user_id;
  if v_profile.frozen then raise exception 'Your account is frozen.'; end if;

  if not exists (select 1 from payment_methods where code = p_payout_method and withdrawals_enabled) then
    raise exception 'Choose how you want to receive the money.';
  end if;
  -- 0011: only a method of the user's own country (no country = Cameroon).
  if not exists (
    select 1 from payment_methods
     where code = p_payout_method
       and country_iso = coalesce(v_profile.country_iso, 'CM')
  ) then
    raise exception 'This payout method is not available in your country.';
  end if;
  v_payout_account := coalesce(nullif(trim(p_payout_account), ''), v_profile.phone);
  if v_payout_account is null or v_payout_account !~ '^\+[0-9]{8,15}$' then
    raise exception 'Enter a valid phone number to receive the money.';
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'Invalid amount.'; end if;
  if p_amount_cents < v_rules.min_cents then raise exception 'Below minimum withdrawal.'; end if;
  if p_amount_cents > v_rules.max_cents then raise exception 'Above maximum withdrawal.'; end if;

  -- 0017: the day and the hours are Cameroon's (Africa/Douala), not UTC's.
  if not (extract(isodow from v_local)::smallint = any(v_rules.allowed_weekdays)) then
    raise exception 'Withdrawals are not available today.' using hint = 'closed_today';
  end if;
  if v_rules.open_time is not null and v_rules.close_time is not null
     and not (v_local::time >= v_rules.open_time and v_local::time < v_rules.close_time) then
    raise exception 'Withdrawals are open from % to % (Cameroon time).',
      left(v_rules.open_time::text, 5), left(v_rules.close_time::text, 5)
      using hint = 'outside_hours';
  end if;

  if v_rules.lock_days > 0 and exists (
    select 1 from deposits
     where user_id = p_user_id and status = 'approved'
       and reviewed_at > now() - make_interval(days => v_rules.lock_days)
  ) then
    raise exception 'Funds are locked for % days after a deposit.', v_rules.lock_days;
  end if;

  -- 0017: phone numbers are never verified, so money can only leave an account
  -- that real money once came into (an SMS credit or an approved deposit).
  if not exists (select 1 from deposits where user_id = p_user_id and status = 'approved') then
    raise exception 'Make a deposit before your first withdrawal.' using hint = 'deposit_required';
  end if;

  -- Lock the wallet before reading the 30-day total (and the balance below).
  select balance_cents into v_balance from wallets where user_id = p_user_id for update;

  -- 0017: the threshold applies to 30 days of withdrawals, not one request.
  if v_rules.kyc_threshold_cents > 0 and v_profile.kyc_status <> 'verified' then
    select coalesce(sum(amount_cents), 0) into v_recent_cents
      from withdrawals
     where user_id = p_user_id
       and status in ('requested', 'approved', 'paid')
       and created_at > now() - interval '30 days';
    if v_recent_cents + p_amount_cents >= v_rules.kyc_threshold_cents then
      raise exception 'KYC verification required for this amount.';
    end if;
  end if;

  v_fee := floor(p_amount_cents::numeric * v_rules.fee_bps / 10000) + v_rules.flat_fee_cents;

  if p_promo_code is not null and trim(p_promo_code) <> '' then
    select * into v_promo from promo_codes
     where code = upper(trim(p_promo_code)) and active and kind = 'fee_waiver'
       and (expires_at is null or expires_at > now())
       and (max_uses is null or uses < max_uses)
     for update;

    if found and not exists (
      select 1 from promo_redemptions where promo_id = v_promo.id and user_id = p_user_id
    ) then
      v_fee := greatest(0, v_fee - floor(v_fee::numeric * v_promo.waiver_bps / 10000));
      v_promo_id := v_promo.id;
      insert into promo_redemptions (promo_id, user_id) values (v_promo.id, p_user_id);
      update promo_codes set uses = uses + 1 where id = v_promo.id;
    end if;
  end if;

  v_fee := least(v_fee, p_amount_cents);

  if v_balance < p_amount_cents then raise exception 'Insufficient balance.'; end if;

  v_new_balance := v_balance - p_amount_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into withdrawals (user_id, amount_cents, fee_cents, net_cents, payout_method, payout_account, promo_id)
  values (p_user_id, p_amount_cents, v_fee, p_amount_cents - v_fee, p_payout_method, v_payout_account, v_promo_id)
  returning id into v_withdrawal_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, -p_amount_cents, v_new_balance, 'withdrawal', 'withdrawals', v_withdrawal_id::text);
end;
$$;


-- ============================================================
-- 13. CONFIRM PAYOUTS (replaces 0002; same signature)
-- The 0002 version plus: no date after today in Cameroon (Africa/Douala).
-- ============================================================
create or replace function public.confirm_payouts(
  p_date date,
  p_admin_id uuid default null  -- ignored; the admin is auth.uid()
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid := auth.uid();
  v_batch_id uuid;
  v_total bigint := 0;
  v_row record;
  v_balance bigint;
  v_new_balance bigint;
  v_interest bigint;
  v_principal bigint;
  v_final boolean;
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  if p_date is null then
    raise exception 'Choose a payout date.';
  end if;
  if p_date > (now() at time zone 'Africa/Douala')::date then
    raise exception 'Payouts cannot be confirmed for a future date.';
  end if;

  if exists (select 1 from payout_batches where payout_date = p_date) then
    raise exception 'Payouts for this date have already been confirmed.';
  end if;

  insert into payout_batches (payout_date, status, created_by)
  values (p_date, 'confirmed', v_admin)
  returning id into v_batch_id;

  for v_row in
    select um.*
      from user_machines um
     where um.status = 'active'
       and um.next_payout_at::date <= p_date
       and not exists (
         select 1 from payouts po where po.user_machine_id = um.id and po.payout_date = p_date
       )
     for update
  loop
    v_final := v_row.cycles_paid + 1 >= v_row.term_cycles;
    v_interest := floor(v_row.price_paid_cents::numeric * v_row.rate_bps / 10000);
    v_principal := case when v_final then v_row.price_paid_cents else 0 end;
    continue when v_interest + v_principal <= 0;

    select balance_cents into v_balance from wallets where user_id = v_row.user_id for update;
    v_new_balance := v_balance;

    if v_interest > 0 then
      v_new_balance := v_new_balance + v_interest;
      insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
      values (v_row.user_id, v_interest, v_new_balance, 'machine_payout', 'user_machines', v_row.id::text);
    end if;

    if v_principal > 0 then
      v_new_balance := v_new_balance + v_principal;
      insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
      values (v_row.user_id, v_principal, v_new_balance, 'machine_capital_return', 'user_machines', v_row.id::text);
    end if;

    update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = v_row.user_id;

    insert into payouts (batch_id, user_machine_id, user_id, payout_date, amount_cents, principal_cents)
    values (v_batch_id, v_row.id, v_row.user_id, p_date, v_interest + v_principal, v_principal);

    update user_machines
       set cycles_paid = cycles_paid + 1,
           next_payout_at = next_payout_at + make_interval(days => v_row.period_days),
           status = case when v_final then 'completed' else status end
     where id = v_row.id;

    v_total := v_total + v_interest + v_principal;
  end loop;

  update payout_batches set total_cents = v_total where id = v_batch_id;

  insert into audit_logs (admin_id, action, target_table, target_id, reason)
  values (v_admin, 'confirm_payouts', 'payout_batches', v_batch_id::text,
          'Confirmed payouts for ' || p_date || ', total: ' || v_total || ' cents');
end;
$$;


-- ============================================================
-- 14. MONEY STATES ONLY MOVE FORWARD
-- The trigger functions are NOT security definer on purpose: current_user is
-- then the caller's role. Inside approve_deposit / review_withdrawal /
-- confirm_payouts (security definer) it is the functions' owner; for a direct
-- update through the Data API it is 'authenticated' (or 'service_role').
-- Backward moves are refused for everyone, the owner included.
-- ============================================================
create or replace function public.guard_deposit_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.user_id is distinct from old.user_id
     or new.amount_cents is distinct from old.amount_cents
     or new.method is distinct from old.method
     or new.reference is distinct from old.reference
     or new.created_at is distinct from old.created_at then
    raise exception 'A deposit''s account, amount, method and reference cannot be changed.';
  end if;

  if new.status is distinct from old.status then
    -- pending -> approved | rejected; approved and rejected are final.
    if old.status <> 'pending' then
      raise exception 'This deposit is already %: it cannot become %.', old.status, new.status;
    end if;
    -- Approving credits the wallet, so only approve_deposit() may do it. A
    -- direct update (Admin > Deposits) may only reject.
    if new.status = 'approved' and current_user in ('authenticated', 'anon', 'service_role') then
      raise exception 'Approve a deposit with approve_deposit(), which credits the wallet.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists deposits_guard_update on public.deposits;
create trigger deposits_guard_update
  before update on public.deposits
  for each row execute function public.guard_deposit_update();


create or replace function public.guard_withdrawal_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.user_id is distinct from old.user_id
     or new.amount_cents is distinct from old.amount_cents
     or new.fee_cents is distinct from old.fee_cents
     or new.net_cents is distinct from old.net_cents
     or new.payout_method is distinct from old.payout_method
     or new.payout_account is distinct from old.payout_account
     or new.promo_id is distinct from old.promo_id
     or new.created_at is distinct from old.created_at then
    raise exception 'A withdrawal''s amounts and payout details cannot be changed after it is requested.';
  end if;

  if new.status is distinct from old.status then
    -- requested -> approved | rejected; approved -> paid | rejected; paid and rejected are final.
    if not ((old.status = 'requested' and new.status in ('approved', 'rejected'))
         or (old.status = 'approved' and new.status in ('paid', 'rejected'))) then
      raise exception 'This withdrawal is %: it cannot become %.', old.status, new.status;
    end if;
    -- Rejecting refunds the wallet: only review_withdrawal() changes a status.
    if current_user in ('authenticated', 'anon', 'service_role') then
      raise exception 'Change a withdrawal''s status with review_withdrawal().';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists withdrawals_guard_update on public.withdrawals;
create trigger withdrawals_guard_update
  before update on public.withdrawals
  for each row execute function public.guard_withdrawal_update();


-- A confirmed batch is what stops a date being paid twice: it keeps its date,
-- stays confirmed, and is never deleted. Its total can only be set to the sum
-- of its payouts (confirm_payouts does exactly that).
create or replace function public.guard_payout_batch_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Payout batches cannot be deleted.';
  end if;

  if new.payout_date is distinct from old.payout_date
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'A payout batch''s date cannot be changed.';
  end if;

  if new.status is distinct from old.status and old.status = 'confirmed' then
    raise exception 'A confirmed payout batch cannot be reopened.';
  end if;

  if new.total_cents is distinct from old.total_cents
     and new.total_cents <> (select coalesce(sum(p.amount_cents), 0) from payouts p where p.batch_id = new.id) then
    raise exception 'A payout batch''s total must equal its payouts.';
  end if;

  return new;
end;
$$;

drop trigger if exists payout_batches_guard on public.payout_batches;
create trigger payout_batches_guard
  before update or delete on public.payout_batches
  for each row execute function public.guard_payout_batch_change();


create or replace function public.guard_payout_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'Payouts cannot be changed or deleted once paid.';
end;
$$;

drop trigger if exists payouts_guard on public.payouts;
create trigger payouts_guard
  before update or delete on public.payouts
  for each row execute function public.guard_payout_change();


-- Payouts and batches are written only by confirm_payouts(): admins read them.
drop policy if exists payout_batches_admin on public.payout_batches;
drop policy if exists payout_batches_admin_select on public.payout_batches;
create policy payout_batches_admin_select on public.payout_batches for select to authenticated
  using (public.is_admin());

drop policy if exists payouts_admin_write on public.payouts;


-- ============================================================
-- 15. PERMISSIONS
-- Supabase grants EXECUTE on new functions to anon and authenticated by
-- default, so every internal one is revoked from them explicitly.
-- ============================================================
revoke execute on function public.sms_fcfa(bigint) from public, anon, authenticated;
revoke execute on function public.sms_balance_events(text, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.sms_balance_chain_check(text, timestamptz, bigint, bigint[], uuid, uuid) from public, anon, authenticated;
revoke execute on function public.sms_auto_credit_hold(uuid, bigint) from public, anon, authenticated;
revoke execute on function public.sms_hold_for_admin(uuid, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.sms_claim_refusal(text) from public, anon, authenticated;
revoke execute on function public.guard_deposit_update() from public, anon, authenticated;
revoke execute on function public.guard_withdrawal_update() from public, anon, authenticated;
revoke execute on function public.guard_payout_batch_change() from public, anon, authenticated;
revoke execute on function public.guard_payout_change() from public, anon, authenticated;

-- Service role only (the API routes).
revoke execute on function public.sms_record_payment(text, text, bigint, text, text, text, timestamptz, text, text, bigint, bigint, bigint, text)
  from public, anon, authenticated;
revoke execute on function public.sms_record_payment(text, text, bigint, text, text, text, timestamptz, text, text)
  from public, anon, authenticated;
revoke execute on function public.sms_record_message(text, text, text, text, text, text, bigint, bigint, bigint, text, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.sms_record_payment(text, text, bigint, text, text, text, timestamptz, text, text, bigint, bigint, bigint, text)
  to service_role;
grant execute on function public.sms_record_payment(text, text, bigint, text, text, text, timestamptz, text, text)
  to service_role;
grant execute on function public.sms_record_message(text, text, text, text, text, text, bigint, bigint, bigint, text, timestamptz, text)
  to service_role;

-- Signed-in users (each checks auth.uid() or is_admin() itself), never visitors.
revoke execute on function public.sms_claim_payment(uuid, text) from public, anon;
revoke execute on function public.sms_open_deposit_request(uuid, text, bigint, text) from public, anon;
revoke execute on function public.request_withdrawal(uuid, bigint, bigint, text, text, text) from public, anon;
revoke execute on function public.confirm_payouts(date, uuid) from public, anon;
revoke execute on function public.admin_credit_sms_payment(uuid, uuid, text) from public, anon;
revoke execute on function public.admin_set_sms_daily_caps(bigint, bigint) from public, anon;
revoke execute on function public.admin_record_sms_message_as_payment(uuid, text, text, bigint, text) from public, anon;
revoke execute on function public.admin_dismiss_sms_message(uuid, text) from public, anon;
revoke execute on function public.sms_flag_stale_payments(int) from public, anon, authenticated;

grant execute on function public.sms_claim_payment(uuid, text) to authenticated;
grant execute on function public.sms_open_deposit_request(uuid, text, bigint, text) to authenticated;
grant execute on function public.request_withdrawal(uuid, bigint, bigint, text, text, text) to authenticated;
grant execute on function public.confirm_payouts(date, uuid) to authenticated;
grant execute on function public.admin_credit_sms_payment(uuid, uuid, text) to authenticated;
grant execute on function public.admin_set_sms_daily_caps(bigint, bigint) to authenticated;
grant execute on function public.admin_record_sms_message_as_payment(uuid, text, text, bigint, text) to authenticated;
grant execute on function public.admin_dismiss_sms_message(uuid, text) to authenticated;
grant execute on function public.sms_flag_stale_payments(int) to service_role;
