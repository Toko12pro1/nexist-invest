-- Payment security fixes for the Mobile Money SMS pipeline (0004) and sign-up (0010).
--
-- 1. AUTO-CREDIT CAP. An MTN payment SMS prints no recipient number and its
--    sender id ("MobileMoney") can be spoofed, so a forged SMS could credit any
--    amount. A payment above payment_settings.sms_auto_credit_max_cents (admin
--    setting, default 200 000 FCFA) is no longer credited automatically: it is
--    parked in 'review' with requires_admin = true. Neither a deposit request
--    nor a transaction-ID claim can credit it; a claim is only noted so the
--    admin sees who asked for it. The admin credits it to the right account
--    with admin_credit_sms_payment(), or rejects it with admin_reject_sms_payment().
-- 2. CLAIM OWNERSHIP. A payment whose payer number is the registered phone of
--    an account can only ever be claimed by that account (before, anyone who
--    knew the transaction id took the money). This holds for both orders:
--    claim first (sms_record_payment ignores other users' pending claims) and
--    SMS first (sms_claim_payment refuses with "Not authorized: ...").
--    Pending claims for ids not seen yet expire after 24 hours.
-- 3. PHONE FROM THE AUTH EMAIL. profiles.phone used to be copied from
--    raw_user_meta_data, which the person signing up writes freely. It is now
--    derived from the auth email <digits>@phone.nexisinvest.app (the address
--    the app signs in with, unique in auth.users). Any other email is refused
--    unless the service role set app_metadata.country_check = 'skip'
--    (an account the owner opens on purpose; it gets no phone). profiles.phone
--    is unique.
-- (4. The forwarder's "Send test" flag is handled in src/app/api/sms/route.ts.)
--
-- DEPLOY ORDER: this runs on the live database BEFORE the new frontend is
-- deployed. Every RPC the current frontend calls keeps its name, parameters
-- and return shape; sms_claim_payment may now also answer {"status":"review"},
-- which the current deposit page shows like "pending".


-- ============================================================
-- 1. SETTINGS: the automatic credit cap
-- One row. Admin-only (a visitor must not learn the threshold). Changed only
-- through admin_set_sms_auto_credit_max(), which writes audit_logs.
-- ============================================================
create table public.payment_settings (
  id boolean primary key default true check (id),
  -- Francs x 100. 0 = every SMS payment waits for an admin.
  sms_auto_credit_max_cents bigint not null default 20000000
    check (sms_auto_credit_max_cents between 0 and 1000000000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

insert into public.payment_settings (id) values (true) on conflict (id) do nothing;

alter table public.payment_settings enable row level security;

create policy payment_settings_admin_select on public.payment_settings for select to authenticated
  using (public.is_admin());

revoke all on public.payment_settings from anon, authenticated;
grant select on public.payment_settings to authenticated;
grant select, insert, update, delete on public.payment_settings to service_role;


create or replace function public.admin_set_sms_auto_credit_max(p_max_fcfa bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old bigint;
  v_new bigint;
begin
  if not public.is_admin() then
    raise exception 'Not authorized.';
  end if;

  -- Whole francs, 0 to 10 000 000 FCFA (the largest deposit request).
  if p_max_fcfa is null or p_max_fcfa < 0 or p_max_fcfa > 10000000 then
    raise exception 'Enter a limit between 0 and 10 000 000 FCFA.';
  end if;
  v_new := p_max_fcfa * 100;

  select sms_auto_credit_max_cents into v_old from payment_settings where id for update;

  insert into payment_settings (id, sms_auto_credit_max_cents, updated_at, updated_by)
  values (true, v_new, now(), auth.uid())
  on conflict (id) do update
    set sms_auto_credit_max_cents = excluded.sms_auto_credit_max_cents,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;

  insert into audit_logs (admin_id, action, target_table, target_id, reason, before_data, after_data)
  values (auth.uid(), 'set_sms_auto_credit_max', 'payment_settings', 'sms_auto_credit_max_cents',
          'SMS auto-credit limit set to ' || p_max_fcfa || ' FCFA',
          jsonb_build_object('sms_auto_credit_max_cents', v_old),
          jsonb_build_object('sms_auto_credit_max_cents', v_new));

  return jsonb_build_object('sms_auto_credit_max_cents', v_new);
end;
$$;


-- ============================================================
-- 2. NEW COLUMNS
-- ============================================================

-- True = only an admin may credit this payment (it was above the cap when it
-- arrived). Claims and deposit requests never credit it.
alter table public.sms_payments
  add column requires_admin boolean not null default false;

-- A pending claim for an id that has not arrived yet lapses after 24 hours.
alter table public.sms_claims add column expires_at timestamptz;
update public.sms_claims set expires_at = created_at + interval '24 hours';
alter table public.sms_claims alter column expires_at set default (now() + interval '24 hours');
alter table public.sms_claims alter column expires_at set not null;
update public.sms_claims set status = 'expired' where status = 'pending' and expires_at <= now();

create index sms_claims_txn_pending_idx on public.sms_claims (transaction_id, created_at)
  where status = 'pending';


-- ============================================================
-- 3. RECORD A FORWARDED PAYMENT SMS (replaces 0004; same signature and result)
-- Changes: (0) the cap; (2) a pending claim only settles the payment when it
-- has not expired and, if the payer number is registered, it is that
-- account's own claim.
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
  v_cap bigint;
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

  -- Serialise with sms_claim_payment() on this transaction id (see 0004).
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

  -- ---- (0) above the automatic credit limit: an admin decides ----
  -- A forged "MobileMoney" SMS cannot be told apart from a real one here, so a
  -- large amount is never credited without a human checking the operator
  -- account. A pending claim for this id stays pending so the admin sees it.
  select sms_auto_credit_max_cents into v_cap from payment_settings where id;
  v_cap := coalesce(v_cap, 20000000);

  if p_amount_cents > v_cap then
    update sms_payments
       set status = 'review',
           requires_admin = true,
           note = 'Above the automatic credit limit of ' || (v_cap / 100)
                  || ' FCFA. Check the money is on the operator account, then credit it by hand.'
     where id = v_payment_id;
    return jsonb_build_object('status', 'review', 'payment_id', v_payment_id);
  end if;

  -- ---- settle: who does this money belong to? ----

  -- (1) the payer's number is the one registered on an account AND that account
  --     has an open deposit request for this operator.
  if v_payer is not null then
    select count(*) into v_match_count from profiles where phone = v_payer;

    if v_match_count > 1 then
      -- Cannot happen since profiles.phone is unique (this migration); kept as a guard.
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
      --      for exactly this amount.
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

  -- (2) claim-first order: the user typed this id before the SMS arrived.
  --     Only a claim that has not expired, and - when the payer number is
  --     registered - only that account's own claim.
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
-- 4. CLAIM A PAYMENT BY TRANSACTION ID (replaces 0004; same signature)
-- The customer still types only the transaction id. New rules:
--   * a payment from a number registered to another account is refused
--     ("Not authorized: ..."; /api/claim answers "not_owner", and the route
--     deployed before this migration answers its existing "forbidden");
--   * a payment held for an admin (requires_admin) is not credited: the claim
--     is noted for the admin and {"status":"review"} comes back;
--   * a pending claim lapses after 24 hours; an expired claim no longer
--     blocks another account and can never settle a payment.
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

  insert into sms_claim_attempts (user_id, transaction_id, succeeded)
  values (p_user_id, v_txn, false)
  returning id into v_attempt_id;

  if v_txn is null or length(v_txn) < 6 then
    raise exception 'Enter the transaction ID exactly as it appears in your payment SMS.';
  end if;

  select id, phone, frozen into v_profile from profiles where id = p_user_id;
  if coalesce(v_profile.frozen, false) then
    raise exception 'Your account is frozen.';
  end if;

  -- Same lock as sms_record_payment().
  perform pg_advisory_xact_lock(4004, hashtext(v_txn));

  -- Claims on this id whose 24 hours are over are retired first.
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
      raise exception 'This transaction has already been used.';
    end if;

    if v_payment.status = 'rejected' then
      raise exception 'This transaction has already been used.';
    end if;

    -- Money from a registered number belongs to that account only.
    if v_payment.payer_msisdn is not null
       and v_profile.phone is distinct from v_payment.payer_msisdn
       and exists (select 1 from profiles where phone = v_payment.payer_msisdn) then
      raise exception 'Not authorized: this payment was sent from a number registered to another account.';
    end if;

    -- Held for an admin (above the cap): note the claim, credit nothing.
    if v_payment.requires_admin then
      insert into sms_claims (user_id, transaction_id, status, expires_at)
      values (p_user_id, v_txn, 'pending', now() + interval '24 hours')
      on conflict (user_id, transaction_id) do update
        set status = 'pending', expires_at = excluded.expires_at
        where sms_claims.status <> 'matched';
      return jsonb_build_object('status', 'review', 'transaction_id', v_txn);
    end if;

    -- 'review' (stale, ambiguous) is still claimable; back to 'unmatched' under
    -- the lock so the credit helper only acts on an 'unmatched' row.
    if v_payment.status = 'review' then
      update sms_payments set status = 'unmatched' where id = v_payment.id;
    end if;

    v_result := public.sms_credit_payment(v_payment.id, p_user_id);

    if v_result->>'status' <> 'credited' then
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
  -- waiting on (expired claims do not count).
  select user_id into v_other_user
    from sms_claims
   where transaction_id = v_txn and status = 'pending' and expires_at > now()
     and user_id <> p_user_id
   limit 1;

  if v_other_user is not null then
    raise exception 'This transaction has already been used.';
  end if;

  -- A new claim, or a renewed one, waits 24 hours for its SMS.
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
-- 5. FLAG STALE PAYMENTS (replaces 0004; same signature and result)
-- Also retires every pending claim whose 24 hours are over. Runs from the
-- phone heartbeat.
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
         note = coalesce(nullif(note, ''), 'No matching account after '
                || greatest(coalesce(p_minutes, 30), 0) || ' minutes.')
   where status = 'unmatched'
     and received_at < now() - make_interval(mins => greatest(coalesce(p_minutes, 30), 0));

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;


-- ============================================================
-- 6. ADMIN: CREDIT A WAITING PAYMENT TO AN ACCOUNT (Admin > Payments)
-- For 'unmatched' and 'review' payments, including those above the cap. Takes
-- the same locks in the same order as the claim path (transaction id, then the
-- payment row), so it cannot credit a payment twice. The credit itself is
-- sms_credit_payment(): deposit row, wallet, ledger, audit log.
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
     set note = left('Credited by an admin' || coalesce(': ' || v_reason, '.'), 500)
   where id = p_payment_id;

  insert into audit_logs (admin_id, action, target_table, target_id, reason, before_data, after_data)
  values (auth.uid(), 'sms_payment_admin_credit', 'sms_payments', p_payment_id::text,
          coalesce(v_reason, 'Credited by hand') || ' (' || v_payment.amount_cents || ' cents, '
            || v_payment.provider || ' transaction ' || v_payment.transaction_id || ')',
          jsonb_build_object('status', v_payment.status,
                             'requires_admin', v_payment.requires_admin,
                             'note', v_payment.note),
          jsonb_build_object('user_id', p_user_id,
                             'amount_cents', v_payment.amount_cents,
                             'deposit_id', v_result->'deposit_id',
                             'balance_after_cents', v_result->'balance_after_cents'));

  return v_result;
end;
$$;


-- ============================================================
-- 7. ADMIN: REJECT A WAITING PAYMENT (a forged or mistaken SMS)
-- 'rejected' is terminal: nobody can claim or credit it afterwards.
-- ============================================================
create or replace function public.admin_reject_sms_payment(
  p_payment_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_txn text;
  v_payment record;
  v_reason text;
begin
  if not public.is_admin() then
    raise exception 'Not authorized.';
  end if;

  v_reason := nullif(trim(coalesce(p_reason, '')), '');
  if v_reason is null then
    raise exception 'Give a reason.';
  end if;

  select transaction_id into v_txn from sms_payments where id = p_payment_id;
  if not found then
    raise exception 'Payment not found.';
  end if;

  perform pg_advisory_xact_lock(4004, hashtext(v_txn));
  select * into v_payment from sms_payments where id = p_payment_id for update;

  if v_payment.status not in ('unmatched', 'review') then
    raise exception 'Only a payment that is still waiting can be rejected.';
  end if;

  update sms_payments
     set status = 'rejected',
         note = left('Rejected by an admin: ' || v_reason, 500)
   where id = p_payment_id;

  update sms_claims
     set status = 'expired'
   where transaction_id = v_payment.transaction_id and status = 'pending';

  insert into audit_logs (admin_id, action, target_table, target_id, reason, before_data, after_data)
  values (auth.uid(), 'sms_payment_admin_reject', 'sms_payments', p_payment_id::text, v_reason,
          jsonb_build_object('status', v_payment.status, 'note', v_payment.note),
          jsonb_build_object('status', 'rejected', 'amount_cents', v_payment.amount_cents));

  return jsonb_build_object('status', 'rejected', 'payment_id', p_payment_id);
end;
$$;


-- ============================================================
-- 8. ONE ACCOUNT PER PHONE NUMBER
-- '' was never a phone; make it null so it does not collide.
-- ============================================================
update public.profiles set phone = null where phone is not null and trim(phone) = '';

-- Stop with a readable message rather than a bare unique violation; nothing is
-- changed automatically, the owner decides which account keeps the number.
do $$
declare
  v_dupes text;
begin
  select string_agg(phone || ' (' || n || ' accounts)', ', ') into v_dupes
    from (select phone, count(*) as n from public.profiles
           where phone is not null group by phone having count(*) > 1) d;
  if v_dupes is not null then
    raise exception 'Several accounts share a phone number: %. Fix profiles.phone, then run this migration again.', v_dupes;
  end if;
end $$;

create unique index profiles_phone_unique_idx on public.profiles (phone)
  where phone is not null;


-- ============================================================
-- 9. SIGN-UP (replaces 0010)
-- The phone is taken from the auth email, never from raw_user_meta_data
-- (which the person signing up sets to anything they like):
--   237690000001@phone.nexisinvest.app  ->  +237690000001
-- The country check from 0010 still applies. Any other email is refused,
-- unless app_metadata.country_check = 'skip' (only the service role can set
-- it): an account the owner opens on purpose, with no phone, or with a phone
-- email from a country that is not switched on.
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_skip boolean;
  v_digits text;
  v_phone text;
  v_country_iso text;
  v_enabled boolean;
begin
  v_skip := coalesce(new.raw_app_meta_data->>'country_check', '') = 'skip';
  v_digits := substring(lower(trim(coalesce(new.email, ''))) from '^([0-9]{8,15})@phone\.nexisinvest\.app$');

  if v_digits is not null then
    v_phone := '+' || v_digits;

    select c.iso2, c.enabled into v_country_iso, v_enabled
      from countries c
     where v_digits like c.dial_code || '%'
     order by length(c.dial_code) desc, c.sort_order, c.iso2
     limit 1;

    if not v_skip and (v_country_iso is null or not coalesce(v_enabled, false)) then
      raise exception 'Sign-up is not available in this country yet.';
    end if;
  elsif not v_skip then
    raise exception 'Sign up with your phone number.';
  end if;

  insert into public.profiles (id, email, phone, full_name, country_iso)
  values (
    new.id,
    coalesce(new.email, ''),
    v_phone,
    new.raw_user_meta_data->>'full_name',
    v_country_iso
  );

  insert into public.wallets (user_id) values (new.id);

  return new;
end;
$$;


-- ============================================================
-- Permissions for the new functions. (create or replace keeps the grants of
-- the functions replaced above.)
-- ============================================================
revoke execute on function public.admin_set_sms_auto_credit_max(bigint) from public, anon;
revoke execute on function public.admin_credit_sms_payment(uuid, uuid, text) from public, anon;
revoke execute on function public.admin_reject_sms_payment(uuid, text) from public, anon;

grant execute on function public.admin_set_sms_auto_credit_max(bigint) to authenticated;
grant execute on function public.admin_credit_sms_payment(uuid, uuid, text) to authenticated;
grant execute on function public.admin_reject_sms_payment(uuid, text) to authenticated;
