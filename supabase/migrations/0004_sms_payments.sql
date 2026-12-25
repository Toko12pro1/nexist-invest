-- Mobile Money SMS -> wallet credit.
--
-- The owner's phone receives payment SMS from MTN MoMo and Orange Money. A
-- companion Android app forwards each one (HMAC-signed) to /api/sms, which
-- parses it and calls sms_record_payment() with the service-role key.
--
-- A payment reaches the right user in one of two ways:
--   1. automatic - the user opened a deposit request (sms_open_deposit_request)
--                  AND paid from the phone number registered on their account.
--                  A payment from a registered number with no open request is
--                  NOT auto-credited; it waits for a transaction-ID claim.
--   2. manual    - the user types the transaction ID on the deposit page,
--                  which calls sms_claim_payment() as themselves.
-- Both orders work for both paths (SMS first or request/claim first).
--
-- ONE TRANSACTION ID MAY BE CREDITED EXACTLY ONCE. That is guaranteed by three
-- things working together:
--   a. unique (provider, transaction_id) on sms_payments - the hard database
--      guarantee that one SMS becomes at most one payment row, however many
--      times the phone retries;
--   b. every credit path takes "select ... for update" on that payment row
--      BEFORE reading its status, and re-checks status while still holding the
--      lock, so a second concurrent caller blocks, then sees 'credited' and is
--      refused;
--   c. the wallet update, the deposits row, the ledger entry and
--      status = 'credited' all happen in that same transaction, so a crash
--      cannot leave a half-credited payment behind.
--
-- Money is bigint "cents" = francs x 100, exactly as in 0001/0002.
-- The amount always comes from the SMS, never from the user.


-- ============================================================
-- TABLES
-- ============================================================

-- One row per forwarded payment SMS that looked like real incoming money.
create table public.sms_payments (
  id uuid primary key default gen_random_uuid(),
  -- A payment_methods code ('mtn_momo', 'orange_money_ci', ...). Methods are
  -- admin-managed and per country (0010); sms_record_payment() only accepts
  -- mobile-money methods (operator <> 'bank').
  provider text not null references public.payment_methods(code),
  -- Normalised by sms_normalize_txn(): trimmed, upper-cased, spaces stripped.
  transaction_id text not null check (length(transaction_id) between 4 and 64),
  amount_cents bigint not null check (amount_cents > 0),
  payer_msisdn text,            -- E.164, e.g. +237699000003
  payer_name text,
  recipient_msisdn text,        -- the merchant number the money landed on
  occurred_at timestamptz,      -- time printed in the SMS, when it has one
  received_at timestamptz not null default now(),
  raw_body text,
  sms_sender text,              -- 'MobileMoney' / 'OrangeMoney'
  status text not null default 'unmatched'
    check (status in ('unmatched', 'credited', 'rejected', 'review')),
  matched_user_id uuid references public.profiles(id),
  deposit_id uuid references public.deposits(id),
  credited_at timestamptz,
  note text,
  -- Replay / duplicate guard. The phone retries until it gets a 2xx, so this
  -- constraint is what makes the whole pipeline idempotent.
  unique (provider, transaction_id)
);

-- A user who paid from a number we don't know types the transaction ID; if the
-- SMS hasn't arrived yet the claim waits here until it does.
create table public.sms_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  transaction_id text not null,
  created_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'matched', 'expired')),
  matched_payment_id uuid references public.sms_payments(id),
  -- One user cannot stack duplicate pending claims for the same id.
  unique (user_id, transaction_id)
);

-- "I'm about to pay from my registered number." Only while one of these is open
-- does a payment from that number credit the account without a transaction ID.
create table public.sms_deposit_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- A payment_methods code. Deleting a method (allowed only while no payment,
  -- deposit or withdrawal uses it, 0010) also drops its leftover open/expired requests.
  provider text not null references public.payment_methods(code) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),  -- what the user said; the SMS amount is what gets credited
  -- Paying from a number that is not the one on the account (a relative's
  -- phone, a second SIM). Null = the registered number. A request with a payer
  -- number only auto-matches an SMS of exactly amount_cents, so nobody can open
  -- requests on strangers' numbers to catch their payments.
  payer_msisdn text check (payer_msisdn is null or payer_msisdn ~ '^\+[0-9]{8,15}$'),
  status text not null default 'open' check (status in ('open', 'fulfilled', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  fulfilled_payment_id uuid references public.sms_payments(id),
  credited_amount_cents bigint
);

-- Every claim attempt, so sms_claim_payment() can rate-limit ID guessing.
create table public.sms_claim_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  transaction_id text,
  succeeded boolean not null default false,
  created_at timestamptz not null default now()
);

-- "Is the owner's phone still forwarding?" - shown at the top of Admin > Payments.
create table public.sms_device_heartbeats (
  device_id text primary key,
  last_seen_at timestamptz not null default now(),
  app_version text,
  battery int check (battery is null or battery between 0 and 100),
  queued_count int check (queued_count is null or queued_count >= 0),
  note text
);

create index sms_payments_status_received_idx on public.sms_payments (status, received_at desc);
create index sms_payments_received_idx on public.sms_payments (received_at desc);
create index sms_payments_txn_idx on public.sms_payments (transaction_id);
create index sms_payments_payer_idx on public.sms_payments (payer_msisdn);
create index sms_payments_user_idx on public.sms_payments (matched_user_id);
create index sms_claims_txn_idx on public.sms_claims (transaction_id);
create index sms_claims_user_idx on public.sms_claims (user_id, created_at desc);
create index sms_claim_attempts_user_idx on public.sms_claim_attempts (user_id, created_at desc);
create index sms_deposit_requests_open_idx on public.sms_deposit_requests (user_id, provider, created_at desc)
  where status = 'open';
create index sms_deposit_requests_payer_idx on public.sms_deposit_requests (payer_msisdn, provider)
  where status = 'open';


-- ============================================================
-- ROW LEVEL SECURITY
-- sms_payments holds other people's phone numbers and names, so users get no
-- access at all - what a user needs to know comes back from the RPC instead.
-- There are no user-writable policies anywhere here: every write goes through
-- the security-definer functions below, called with the service-role key.
-- ============================================================

alter table public.sms_payments enable row level security;
alter table public.sms_claims enable row level security;
alter table public.sms_claim_attempts enable row level security;
alter table public.sms_device_heartbeats enable row level security;
alter table public.sms_deposit_requests enable row level security;

create policy sms_deposit_requests_select on public.sms_deposit_requests for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy sms_payments_admin_select on public.sms_payments for select to authenticated
  using (public.is_admin());

create policy sms_claims_select on public.sms_claims for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy sms_claim_attempts_admin_select on public.sms_claim_attempts for select to authenticated
  using (public.is_admin());

create policy sms_device_heartbeats_admin_select on public.sms_device_heartbeats for select to authenticated
  using (public.is_admin());


-- ============================================================
-- NORMALISE A TYPED OR PARSED TRANSACTION ID
-- MTN ids are digits (12345678901); Orange ids look like PP260101.1200.T00001.
-- Both are stored and compared upper-cased with all whitespace removed, so a
-- user who types "pp260101.1200.t00001" or pastes it with spaces still matches.
-- ============================================================
create or replace function public.sms_normalize_txn(p_txn text)
returns text
language sql
immutable
set search_path = public
as $$
  select nullif(upper(regexp_replace(coalesce(p_txn, ''), '\s', '', 'g')), '');
$$;


-- ============================================================
-- CREDIT A PAYMENT TO A USER  (shared internal helper)
--
-- Locks the payment row first and only then reads its status, so two callers
-- racing on the same transaction id serialise here: the loser blocks on the
-- lock, wakes up seeing 'credited', and gets 'already_credited' back (which its
-- caller turns into "This transaction has already been used.").
--
-- Credits only a row whose status is 'unmatched'. Callers that want to credit a
-- payment parked in 'review' put it back to 'unmatched' under the same lock
-- first; 'credited' and 'rejected' are terminal and are never re-credited.
-- ============================================================
create or replace function public.sms_credit_payment(
  p_payment_id uuid,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment record;
  v_balance bigint;
  v_new_balance bigint;
  v_deposit_id uuid;
  v_reference text;
begin
  -- (1) LOCK, then (2) read status. Never the other way round.
  select * into v_payment from sms_payments where id = p_payment_id for update;
  if not found then
    raise exception 'Payment not found.';
  end if;

  if v_payment.status = 'credited' then
    return jsonb_build_object(
      'status', 'already_credited',
      'payment_id', v_payment.id,
      'user_id', v_payment.matched_user_id,
      'amount_cents', v_payment.amount_cents
    );
  end if;

  if v_payment.status = 'rejected' then
    return jsonb_build_object('status', 'rejected', 'payment_id', v_payment.id);
  end if;

  if v_payment.status <> 'unmatched' then
    return jsonb_build_object('status', v_payment.status, 'payment_id', v_payment.id);
  end if;

  if p_user_id is null or not exists (select 1 from profiles where id = p_user_id) then
    raise exception 'User not found.';
  end if;

  -- A deposit row so the money shows up in the user's normal deposit history.
  -- The reference is derived from (provider, transaction_id), which is unique.
  v_reference := 'SMS-' || upper(left(v_payment.provider, 3)) || '-' || v_payment.transaction_id;

  insert into deposits (user_id, amount_cents, method, reference, status, reviewed_at)
  values (p_user_id, v_payment.amount_cents, v_payment.provider, v_reference, 'approved', now())
  on conflict (reference) do nothing
  returning id into v_deposit_id;

  if v_deposit_id is null then
    -- Astronomically unlikely, but never fail a real payment over a reference clash.
    v_reference := v_reference || '-' || replace(p_payment_id::text, '-', '');
    insert into deposits (user_id, amount_cents, method, reference, status, reviewed_at)
    values (p_user_id, v_payment.amount_cents, v_payment.provider, v_reference, 'approved', now())
    returning id into v_deposit_id;
  end if;

  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  if not found then
    insert into wallets (user_id) values (p_user_id) on conflict (user_id) do nothing;
    select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  end if;

  v_new_balance := v_balance + v_payment.amount_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, v_payment.amount_cents, v_new_balance, 'deposit', 'deposits', v_deposit_id::text);

  update sms_payments
     set status = 'credited',
         matched_user_id = p_user_id,
         deposit_id = v_deposit_id,
         credited_at = now(),
         note = null
   where id = p_payment_id;

  update sms_claims
     set status = 'matched', matched_payment_id = p_payment_id
   where transaction_id = v_payment.transaction_id
     and user_id = p_user_id
     and status = 'pending';

  -- Anybody else still waiting on this id is waiting for money that now has an
  -- owner; retire their claim so it can never latch onto a later payment.
  update sms_claims
     set status = 'expired'
   where transaction_id = v_payment.transaction_id
     and user_id <> p_user_id
     and status = 'pending';

  -- No admin did this; the SMS did.
  insert into audit_logs (admin_id, action, target_table, target_id, reason, after_data)
  values (null, 'sms_deposit_credited', 'sms_payments', p_payment_id::text,
          'Credited ' || v_payment.amount_cents || ' cents from ' || v_payment.provider
            || ' transaction ' || v_payment.transaction_id,
          jsonb_build_object(
            'user_id', p_user_id,
            'deposit_id', v_deposit_id,
            'amount_cents', v_payment.amount_cents,
            'balance_after_cents', v_new_balance,
            'payer_msisdn', v_payment.payer_msisdn
          ));

  return jsonb_build_object(
    'status', 'credited',
    'payment_id', p_payment_id,
    'user_id', p_user_id,
    'deposit_id', v_deposit_id,
    'amount_cents', v_payment.amount_cents,
    'balance_after_cents', v_new_balance
  );
end;
$$;


-- ============================================================
-- CLOSE A DEPOSIT REQUEST ONCE ITS PAYMENT IS CREDITED (internal)
-- p_request_id null = the user's newest open request for this operator, if any
-- (a payment credited by transaction ID also settles the request the deposit
-- page is waiting on).
-- ============================================================
create or replace function public.sms_fulfil_deposit_request(
  p_user_id uuid,
  p_provider text,
  p_payment_id uuid,
  p_amount_cents bigint,
  p_request_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request_id uuid := p_request_id;
begin
  if v_request_id is null then
    select id into v_request_id
      from sms_deposit_requests
     where user_id = p_user_id and provider = p_provider
       and status = 'open' and expires_at > now()
     order by created_at desc
     limit 1
     for update;
  end if;

  if v_request_id is not null then
    update sms_deposit_requests
       set status = 'fulfilled',
           fulfilled_payment_id = p_payment_id,
           credited_amount_cents = p_amount_cents
     where id = v_request_id and status = 'open';
  end if;
end;
$$;


-- ============================================================
-- RECORD A FORWARDED PAYMENT SMS  (service_role, from /api/sms)
-- Idempotent: a replayed SMS hits the unique constraint and returns
-- {"status":"duplicate"} without touching any wallet.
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
  p_sms_sender text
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
begin
  -- Only the service role (no end-user identity) or an admin may record payments.
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Not authorized.';
  end if;

  -- Any mobile-money method the admin has set up (payment_methods), in any
  -- country. Bank transfers have no SMS to forward. deposits_enabled is not
  -- checked: money that really arrived is always recorded.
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

  -- Serialise with sms_claim_payment() on this transaction id. Without it, an
  -- SMS and a claim committing at the same moment each miss the other's
  -- uncommitted row and both stay pending forever. Whoever waits here sees the
  -- other's committed rows in its next statement (read committed).
  perform pg_advisory_xact_lock(4004, hashtext(v_txn));

  insert into sms_payments (
    provider, transaction_id, amount_cents, payer_msisdn, payer_name,
    recipient_msisdn, occurred_at, raw_body, sms_sender
  )
  values (
    p_provider, v_txn, p_amount_cents, v_payer,
    nullif(trim(coalesce(p_payer_name, '')), ''),
    nullif(trim(coalesce(p_recipient_msisdn, '')), ''),
    p_occurred_at, p_raw_body, nullif(trim(coalesce(p_sms_sender, '')), '')
  )
  on conflict (provider, transaction_id) do nothing
  returning id into v_payment_id;

  -- Already seen this exact (provider, transaction_id): nothing more to do.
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

  -- ---- settle: who does this money belong to? ----

  -- (1) the payer's number is the one registered on an account AND that account
  --     has an open deposit request for this operator. A registered number with
  --     no open request falls through and waits for a transaction-ID claim.
  if v_payer is not null then
    select count(*) into v_match_count from profiles where phone = v_payer;

    if v_match_count > 1 then
      update sms_payments
         set status = 'review',
             note = 'Several accounts use this phone number - match by hand.'
       where id = v_payment_id;
      return jsonb_build_object('status', 'review', 'payment_id', v_payment_id);
    end if;

    if v_match_count = 1 then
      -- A registered number only ever credits its own account.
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
      end if;
    else
      -- (1b) an unregistered number that someone named as their payer number,
      --      for exactly this amount. Two such requests = ambiguous, so a human
      --      (or the transaction ID) decides.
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
      end if;
    end if;
  end if;

  -- (2) claim-first order: the user typed this id before the SMS arrived
  if v_user_id is null then
    select * into v_claim
      from sms_claims
     where transaction_id = v_txn and status = 'pending'
     order by created_at asc
     limit 1;

    if found then
      v_user_id := v_claim.user_id;
    end if;
  end if;

  if v_user_id is null then
    return jsonb_build_object('status', 'unmatched', 'payment_id', v_payment_id);
  end if;

  -- Never auto-credit a frozen account; park it for an admin instead.
  if exists (select 1 from profiles where id = v_user_id and frozen) then
    update sms_payments
       set status = 'review',
           note = 'Matched account is frozen - review before crediting.'
     where id = v_payment_id;
    return jsonb_build_object('status', 'review', 'payment_id', v_payment_id);
  end if;

  -- Lock the row and re-check its status before crediting (same rule as the
  -- claim path). sms_credit_payment() does both; this is just belt and braces
  -- for the auto-match path.
  select * into v_locked from sms_payments where id = v_payment_id for update;
  if v_locked.status <> 'unmatched' then
    return jsonb_build_object('status', v_locked.status, 'payment_id', v_payment_id);
  end if;

  v_result := public.sms_credit_payment(v_payment_id, v_user_id);

  if v_result->>'status' = 'credited' then
    perform public.sms_fulfil_deposit_request(v_user_id, p_provider, v_payment_id, p_amount_cents, v_request_id);
  end if;

  return v_result;
end;
$$;


-- ============================================================
-- CLAIM A PAYMENT BY TRANSACTION ID  (authenticated user, from /api/claim)
-- The user never supplies an amount - only an id. The amount is whatever the
-- SMS said.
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
  v_other_user uuid;
  v_result jsonb;
begin
  if p_user_id is distinct from auth.uid() then
    raise exception 'Not authorized.';
  end if;

  -- One claim at a time per user, so parallel requests can't all read the same
  -- attempt count and slip past the limit together.
  perform pg_advisory_xact_lock(4005, hashtext(p_user_id::text));

  -- Rate limit: at most 10 claim attempts per user per hour, so nobody can sit
  -- there guessing transaction ids.
  select count(*) into v_attempts
    from sms_claim_attempts
   where user_id = p_user_id and created_at > now() - interval '1 hour';

  if v_attempts >= 10 then
    raise exception 'Too many attempts. Please wait and try again.';
  end if;

  v_txn := public.sms_normalize_txn(p_transaction_id);

  -- Log the attempt before doing any work. Note: a raise below rolls this row
  -- back with the rest of the transaction, which is fine - the paths an abuser
  -- would walk (unknown id -> pending claim) return normally, so their attempts
  -- do accumulate and the limit still bites.
  insert into sms_claim_attempts (user_id, transaction_id, succeeded)
  values (p_user_id, v_txn, false)
  returning id into v_attempt_id;

  if v_txn is null or length(v_txn) < 6 then
    raise exception 'Enter the transaction ID exactly as it appears in your payment SMS.';
  end if;

  if exists (select 1 from profiles where id = p_user_id and frozen) then
    raise exception 'Your account is frozen.';
  end if;

  -- Same lock as sms_record_payment(): an SMS for this id that is being
  -- recorded right now commits before we look for it (see the note there).
  perform pg_advisory_xact_lock(4004, hashtext(v_txn));

  -- Locate the payment to act on, preferring one still waiting for an owner.
  -- This read decides only WHICH row to lock, never whether to credit it: that
  -- decision is made below, after the lock, from the row's committed status.
  select id into v_candidate_id
    from sms_payments
   where transaction_id = v_txn
   order by (status in ('unmatched', 'review')) desc, received_at asc
   limit 1;

  if v_candidate_id is not null then
    -- LOCK FIRST, then read the status, then decide. A second user claiming the
    -- same id at the same moment blocks right here; when it wakes up the row
    -- reads 'credited' and it is turned away.
    select * into v_payment from sms_payments where id = v_candidate_id for update;

    if v_payment.status = 'credited' then
      if v_payment.matched_user_id = p_user_id then
        -- Their own payment, already credited automatically by phone number.
        update sms_claim_attempts set succeeded = true where id = v_attempt_id;
        return jsonb_build_object(
          'status', 'already_credited',
          'amount_cents', v_payment.amount_cents
        );
      end if;
      raise exception 'This transaction has already been used.';
    end if;

    if v_payment.status = 'rejected' then
      raise exception 'This transaction has already been used.';
    end if;

    -- 'review' means "money received, nobody credited yet" - still claimable.
    -- Put it back to 'unmatched' under the lock we already hold so the credit
    -- helper only ever acts on an 'unmatched' row.
    if v_payment.status = 'review' then
      update sms_payments set status = 'unmatched' where id = v_payment.id;
    end if;

    v_result := public.sms_credit_payment(v_payment.id, p_user_id);

    if v_result->>'status' <> 'credited' then
      -- Someone else got there first.
      raise exception 'This transaction has already been used.';
    end if;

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
  -- waiting on.
  select user_id into v_other_user
    from sms_claims
   where transaction_id = v_txn and status = 'pending' and user_id <> p_user_id
   limit 1;

  if v_other_user is not null then
    raise exception 'This transaction has already been used.';
  end if;

  insert into sms_claims (user_id, transaction_id, status)
  values (p_user_id, v_txn, 'pending')
  on conflict (user_id, transaction_id) do update
    set status = case when sms_claims.status = 'expired' then 'pending' else sms_claims.status end;

  return jsonb_build_object('status', 'pending', 'transaction_id', v_txn);
end;
$$;


-- ============================================================
-- OPEN A DEPOSIT REQUEST  (authenticated user, from the deposit page)
-- For 24 hours, a payment on this operator from the paying number is credited
-- without a transaction ID. The paying number is the one registered on the
-- account, or p_payer_msisdn when the user pays from another phone. In that
-- case the SMS amount must equal p_amount_cents, and a number registered to a
-- different account is refused. A matching payment that already arrived in the
-- last 30 minutes (paid first, pressed Continue after) is credited right here.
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
  v_result jsonb;
begin
  if p_user_id is distinct from auth.uid() then
    raise exception 'Not authorized.';
  end if;

  -- A mobile-money method from payment_methods that currently takes deposits.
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

  -- Same per-user lock as sms_claim_payment(), so a claim and a new request by
  -- one user never interleave.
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
    v_payer := null;  -- they typed their own registered number
  end if;

  if v_payer is not null then
    if v_payer !~ '^\+[0-9]{8,15}$' then
      raise exception 'Invalid payer number.';
    end if;
    -- A number on someone else's account only ever credits that account.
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

  -- One open request at a time.
  update sms_deposit_requests set status = 'expired'
   where user_id = p_user_id and status = 'open';

  insert into sms_deposit_requests (user_id, provider, amount_cents, payer_msisdn)
  values (p_user_id, p_provider, p_amount_cents, v_payer)
  returning id, expires_at into v_request_id, v_expires_at;

  -- Paid first, opened the request second: pick that payment up now, under the
  -- same rules sms_record_payment applies when the SMS comes after the request.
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
      -- sms_credit_payment locks the row and re-checks its status, so a claim
      -- racing for the same payment can't make it credit twice.
      v_result := public.sms_credit_payment(v_payment_id, p_user_id);
      if v_result->>'status' = 'credited' then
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

  return jsonb_build_object('request_id', v_request_id, 'status', 'open', 'expires_at', v_expires_at);
end;
$$;


-- ============================================================
-- FLAG STALE PAYMENTS (admin / scheduled)
-- Money that nobody has claimed after N minutes needs a human to look at it.
-- 'review' is still claimable - it is a flavour of 'unmatched', not a refusal.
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

  update sms_payments
     set status = 'review',
         note = coalesce(nullif(note, ''), 'No matching account after '
                || greatest(coalesce(p_minutes, 30), 0) || ' minutes.')
   where status = 'unmatched'
     and received_at < now() - make_interval(mins => greatest(coalesce(p_minutes, 30), 0));

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;


-- ============================================================
-- FORWARDER HEARTBEAT (service_role, from /api/sms/heartbeat)
-- ============================================================
create or replace function public.sms_record_heartbeat(
  p_device_id text,
  p_app_version text default null,
  p_battery int default null,
  p_queued_count int default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_device text;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Not authorized.';
  end if;

  v_device := nullif(trim(coalesce(p_device_id, '')), '');
  if v_device is null then
    raise exception 'Missing device id.';
  end if;

  insert into sms_device_heartbeats (device_id, last_seen_at, app_version, battery, queued_count, note)
  values (
    left(v_device, 128), now(),
    nullif(trim(coalesce(p_app_version, '')), ''),
    case when p_battery between 0 and 100 then p_battery else null end,
    case when p_queued_count >= 0 then p_queued_count else null end,
    nullif(trim(coalesce(p_note, '')), '')
  )
  on conflict (device_id) do update
    set last_seen_at = excluded.last_seen_at,
        app_version  = coalesce(excluded.app_version, sms_device_heartbeats.app_version),
        battery      = coalesce(excluded.battery, sms_device_heartbeats.battery),
        queued_count = coalesce(excluded.queued_count, sms_device_heartbeats.queued_count),
        note         = excluded.note;

  return jsonb_build_object('status', 'ok', 'device_id', left(v_device, 128));
end;
$$;


-- ============================================================
-- Permissions.
-- Users may only claim. Everything else is service_role (the API routes) or the
-- functions calling each other internally.
-- ============================================================
revoke execute on function public.sms_normalize_txn(text) from public, anon;
revoke execute on function public.sms_credit_payment(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.sms_record_payment(text, text, bigint, text, text, text, timestamptz, text, text) from public, anon, authenticated;
revoke execute on function public.sms_claim_payment(uuid, text) from public, anon;
revoke execute on function public.sms_flag_stale_payments(int) from public, anon, authenticated;
revoke execute on function public.sms_record_heartbeat(text, text, int, int, text) from public, anon, authenticated;
revoke execute on function public.sms_fulfil_deposit_request(uuid, text, uuid, bigint, uuid) from public, anon, authenticated;
revoke execute on function public.sms_open_deposit_request(uuid, text, bigint, text) from public, anon;

grant execute on function public.sms_claim_payment(uuid, text) to authenticated;
grant execute on function public.sms_open_deposit_request(uuid, text, bigint, text) to authenticated;

grant execute on function public.sms_normalize_txn(text) to service_role;
grant execute on function public.sms_credit_payment(uuid, uuid) to service_role;
grant execute on function public.sms_record_payment(text, text, bigint, text, text, text, timestamptz, text, text) to service_role;
grant execute on function public.sms_claim_payment(uuid, text) to service_role;
grant execute on function public.sms_flag_stale_payments(int) to service_role;
grant execute on function public.sms_record_heartbeat(text, text, int, int, text) to service_role;
