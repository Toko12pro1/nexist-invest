-- 0019: referral programme - invite links, ambassadors, rewards.
--
-- 1. CODES AND LINKS. Every profile has profiles.referral_code: 8 characters
--    from ABCDEFGHJKLMNPQRSTUVWXYZ23456789 (no I, O, 0 or 1), made on insert and
--    backfilled below. An admin may set a custom code (4 to 16 of A-Z, 0-9). The
--    invite link is /register?ref=CODE: the register page passes the code as
--    raw_user_meta_data.ref and handle_new_user sets referred_by / referred_at.
--    Spaces and lower case are forgiven; an unknown, empty or malformed code is
--    ignored and never makes a sign-up fail. referred_by is written at sign-up
--    only and never changes (it becomes null only if the referrer's account is
--    deleted); a profile can never refer itself.
-- 2. QUALIFICATION. A referred member qualifies once, on their first credited
--    deposit of at least referral_settings.qualifying_deposit_min_cents
--    (default 2 000 FCFA). Smaller deposits before it neither qualify nor
--    disqualify ("first deposit >= minimum, any time"). A credited deposit is a
--    ledger entry of type 'deposit', written only by sms_credit_payment (every
--    SMS path: deposit request, transaction-ID claim, request pick-up, admin
--    credit of a held payment) and approve_deposit (manual deposit); both now
--    call referral_on_deposit(). Admin balance adjustments, rewards, payouts,
--    casino wins and refunds never qualify anyone.
--    Anti-fraud, silent (only audit_logs 'referral_not_qualified' shows it): a
--    deposit whose payer number (from the SMS) is the referrer's phone, or is
--    the payer number another referral of the same referrer qualified with,
--    does not qualify; a later deposit from another number still can. A manual
--    deposit has no payer number and is not checked.
-- 3. REWARDS (referral_settings, Admin > Referrals). Role 'user' = customer
--    programme, role 'ambassador' (new; an admin sets it) = ambassador
--    programme; admins earn nothing. A reward is due when a member qualifies
--    and the referrer's qualified members have grown by at least one block
--    (the programme's block size, under the CURRENT terms) since their last
--    reward of that programme (or since zero): n - n_at_last_reward >= size.
--    Rewards are numbered 1, 2, 3... per programme (block_no). Customers are
--    paid once (repeat off by default), ambassadors at every block (repeat on
--    by default). The reward is credited at once (ledger 'referral_reward',
--    wallet row locked) and recorded in referral_rewards with the qualified
--    count it was paid at; unique (referrer_id, kind, block_no) means nothing
--    is paid twice. A block reached while the programme was off or the
--    referrer's account was frozen is paid (once) at the next qualification.
--    When the terms change (settings or an ambassador's own terms), rewards
--    already paid stay paid and the next one is counted from the last one with
--    the new block size and amount.
--    Not here on purpose: any commission on members' gains or payouts.
-- 4. WITHDRAWALS. request_withdrawal (the 0017 version) lets ambassadors
--    withdraw without a deposit of their own (section 6 adds per-account limits).
-- 5. AMBASSADOR TERMS (admin_set_ambassador_terms). profiles.ambassador_block_size
--    and profiles.ambassador_reward_cents override the settings for one
--    ambassador; null = the referral_settings value. The repeat flag stays global.
-- 6. PER-ACCOUNT WITHDRAWAL LIMITS (admin_set_withdrawal_limits), any account:
--      profiles.withdrawals_blocked        refused, hint 'withdrawals_blocked'
--      profiles.withdrawal_max_cents       per request; when set it REPLACES the
--                                          global maximum (null = global rule),
--                                          hint 'user_max_exceeded'
--      profiles.withdrawal_daily_max_cents total per Cameroon (Africa/Douala) day
--                                          of requested/approved/paid withdrawals
--                                          plus this one; null = no daily cap,
--                                          hint 'user_daily_max_exceeded'
--    The admin's reason for a block is kept in withdrawal_block_notes, a
--    table only admins read: on profiles, the user could read it through the
--    Data API (profiles_select lets everyone read their own row).
--    Refusals carry the amounts in the message (FCFA, like 0017's hours) and,
--    for the two caps, a JSON detail: {"limit_cents": n} and
--    {"limit_cents": n, "remaining_cents": m}.
--
-- LOCKS. The deposit path holds the member's wallet row. The referral step then
-- takes a per-referrer advisory lock (one qualification at a time per
-- referrer: the count, the payer-number check and the reward see each other),
-- and to pay, the referrer's profile row (key share) and then wallet row - the
-- profile-before-wallet order the casino uses. The referral tree has no
-- cycles, so two deposits never wait on each other in a circle. Any error in
-- the referral step is caught and written to audit_logs ('referral_error'): a
-- real deposit is never refused because of the referral bonus.


-- ============================================================
-- 1. ROLES AND LEDGER ENTRY TYPE
-- ============================================================
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('user', 'admin', 'ambassador'));

alter table public.ledger_entries drop constraint if exists ledger_entries_entry_type_check;
alter table public.ledger_entries add constraint ledger_entries_entry_type_check check (entry_type in (
  'deposit', 'withdrawal', 'withdrawal_fee', 'withdrawal_refund', 'machine_purchase', 'machine_payout', 'machine_capital_return',
  'video_reward', 'task_reward', 'casino_stake', 'casino_win', 'promo_bonus', 'admin_adjustment',
  'referral_reward'
));


-- ============================================================
-- 2. PROFILE COLUMNS
-- ============================================================
alter table public.profiles
  add column referral_code text,
  add column referred_by uuid references public.profiles(id) on delete set null,
  add column referred_at timestamptz,
  add column referral_qualified_at timestamptz,
  -- Internal: the payer number of the SMS deposit the member qualified with
  -- (null for a manual deposit). Compared by the anti-fraud check.
  add column referral_payer_msisdn text,
  -- When the account became an ambassador; null while it is not one.
  add column ambassador_since timestamptz,
  -- 5. This ambassador's own terms; null = referral_settings.
  add column ambassador_block_size integer
    check (ambassador_block_size is null or ambassador_block_size between 1 and 1000),
  add column ambassador_reward_cents bigint
    check (ambassador_reward_cents is null or ambassador_reward_cents between 0 and 10000000),
  -- 6. Per-account withdrawal limits (the reason for a block is in withdrawal_block_notes).
  add column withdrawals_blocked boolean not null default false,
  add column withdrawal_max_cents bigint
    check (withdrawal_max_cents is null or withdrawal_max_cents >= 0),
  add column withdrawal_daily_max_cents bigint
    check (withdrawal_daily_max_cents is null or withdrawal_daily_max_cents >= 0);

-- A fresh code nobody has. Codes are public (they are in the invite link), so
-- random() is enough; the unique index is the real guarantee.
create or replace function public.referral_new_code()
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    v_code := '';
    for i in 1..8 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * 32)::int, 1);
    end loop;
    exit when not exists (select 1 from profiles where referral_code = v_code);
  end loop;
  return v_code;
end;
$$;

create unique index profiles_referral_code_key on public.profiles (referral_code);

-- Backfill, one statement per row so each new code sees the ones before it.
do $$
declare
  v_id uuid;
begin
  for v_id in select id from public.profiles where referral_code is null order by created_at, id loop
    update public.profiles set referral_code = public.referral_new_code() where id = v_id;
  end loop;
end $$;

alter table public.profiles alter column referral_code set not null;
alter table public.profiles add constraint profiles_referral_code_check
  check (referral_code ~ '^[A-Z0-9]{4,16}$');
alter table public.profiles add constraint profiles_no_self_referral
  check (referred_by is null or referred_by <> id);

create index profiles_referred_by_idx on public.profiles (referred_by, created_at desc)
  where referred_by is not null;
create index profiles_ambassadors_idx on public.profiles (ambassador_since desc)
  where role = 'ambassador';


-- ============================================================
-- 3. PROFILE TRIGGERS
-- ============================================================

-- New profile: a code, and no qualification or ambassador date it did not earn.
create or replace function public.profiles_referral_defaults()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.referral_code is null or btrim(new.referral_code) = '' then
    new.referral_code := public.referral_new_code();
  end if;
  if new.referred_by is null then
    new.referred_at := null;
  elsif new.referred_at is null then
    new.referred_at := now();
  end if;
  new.referral_qualified_at := null;
  new.referral_payer_msisdn := null;
  new.ambassador_since := case when new.role = 'ambassador' then now() end;
  return new;
end;
$$;

create trigger profiles_referral_defaults
  before insert on public.profiles
  for each row execute function public.profiles_referral_defaults();

-- Users cannot update profiles at all (only profiles_admin_update exists). This
-- guard is NOT security definer on purpose, like the 0017 guards: current_user
-- is 'authenticated' for an admin's direct update through the Data API, and the
-- functions' owner inside the security-definer RPCs below.
--   * referred_by / referred_at never change, for anyone, the owner included.
--     The only exception: the foreign key clearing referred_by when the
--     referrer's account is deleted (the referrer's row is then already gone).
--   * referral_code, the qualification and the ambassador date change only
--     through the RPCs (validated and audited), never by a direct update.
--   * so do an ambassador's own terms and the per-account withdrawal limits.
--   * ambassador_since follows role.
create or replace function public.profiles_referral_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_api boolean := current_user in ('authenticated', 'anon', 'service_role');
begin
  if new.referred_by is distinct from old.referred_by or new.referred_at is distinct from old.referred_at then
    if v_api
       or new.referred_by is not null
       or new.referred_at is distinct from old.referred_at
       or exists (select 1 from profiles where id = old.referred_by) then
      raise exception 'Referral links cannot be changed.';
    end if;
  end if;

  if v_api and (new.referral_code is distinct from old.referral_code
                or new.referral_qualified_at is distinct from old.referral_qualified_at
                or new.referral_payer_msisdn is distinct from old.referral_payer_msisdn
                or new.ambassador_since is distinct from old.ambassador_since) then
    raise exception 'Referral codes and qualifications change only through the referral functions.';
  end if;

  if v_api and (new.ambassador_block_size is distinct from old.ambassador_block_size
                or new.ambassador_reward_cents is distinct from old.ambassador_reward_cents
                or new.withdrawals_blocked is distinct from old.withdrawals_blocked
                or new.withdrawal_max_cents is distinct from old.withdrawal_max_cents
                or new.withdrawal_daily_max_cents is distinct from old.withdrawal_daily_max_cents) then
    raise exception 'Withdrawal limits and ambassador terms change only through the admin functions.';
  end if;

  if new.role is distinct from old.role then
    new.ambassador_since := case when new.role = 'ambassador' then now() end;
  end if;

  return new;
end;
$$;

create trigger profiles_referral_guard
  before update on public.profiles
  for each row execute function public.profiles_referral_guard();


-- ============================================================
-- 4. SETTINGS (one row; Admin > Referrals writes it through
--    admin_update_referral_settings). Signed-in users read it: their referral
--    page shows the block size, the reward and the qualifying deposit.
-- ============================================================
create table public.referral_settings (
  id integer primary key default 1 check (id = 1),
  customer_enabled boolean not null default true,
  customer_block_size integer not null default 10 check (customer_block_size between 1 and 1000),
  customer_reward_cents bigint not null default 150000 check (customer_reward_cents between 0 and 10000000),
  customer_repeat boolean not null default false,
  ambassador_enabled boolean not null default true,
  ambassador_block_size integer not null default 5 check (ambassador_block_size between 1 and 1000),
  ambassador_reward_cents bigint not null default 70000 check (ambassador_reward_cents between 0 and 10000000),
  ambassador_repeat boolean not null default true,
  qualifying_deposit_min_cents bigint not null default 200000 check (qualifying_deposit_min_cents >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

insert into public.referral_settings (id) values (1) on conflict (id) do nothing;

alter table public.referral_settings enable row level security;

create policy referral_settings_select on public.referral_settings for select to authenticated
  using (true);

revoke all on public.referral_settings from anon, authenticated;
grant select on public.referral_settings to authenticated;
grant select, insert, update, delete on public.referral_settings to service_role;


-- ============================================================
-- 5. REWARDS PAID. Written only by referral_pay_due(); the referrer reads
--    their own rows, admins read all.
-- ============================================================
create table public.referral_rewards (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('customer', 'ambassador')),
  block_no integer not null check (block_no > 0),
  qualified_count integer not null check (qualified_count > 0),
  amount_cents bigint not null check (amount_cents > 0),
  created_at timestamptz not null default now(),
  unique (referrer_id, kind, block_no)
);

create index referral_rewards_referrer_created_idx on public.referral_rewards (referrer_id, created_at desc);

alter table public.referral_rewards enable row level security;

create policy referral_rewards_select on public.referral_rewards for select to authenticated
  using (referrer_id = auth.uid() or public.is_admin());

revoke all on public.referral_rewards from anon, authenticated;
grant select on public.referral_rewards to authenticated;
grant select, insert, update, delete on public.referral_rewards to service_role;


-- ============================================================
-- 5b. WHY AN ACCOUNT'S WITHDRAWALS ARE BLOCKED (admin-only note, never shown
--     to the user). Written only by admin_set_withdrawal_limits.
-- ============================================================
create table public.withdrawal_block_notes (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  reason text check (reason is null or char_length(reason) <= 500),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

alter table public.withdrawal_block_notes enable row level security;

create policy withdrawal_block_notes_admin_select on public.withdrawal_block_notes for select to authenticated
  using (public.is_admin());

revoke all on public.withdrawal_block_notes from anon, authenticated;
grant select on public.withdrawal_block_notes to authenticated;
grant select, insert, update, delete on public.withdrawal_block_notes to service_role;


-- ============================================================
-- 6. INTERNAL HELPERS
-- ============================================================

-- '  ab12 cd ' -> 'AB12CD'; null when nothing is left.
create or replace function public.referral_clean_code(p_code text)
returns text
language sql
immutable
set search_path = public
as $$
  select nullif(upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g')), '');
$$;

-- An admin's custom code, cleaned and checked. Null in = null out (keep the
-- current code). Raises for a malformed code or one another account uses.
create or replace function public.referral_valid_code(p_code text, p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := public.referral_clean_code(p_code);
begin
  if v_code is null then
    return null;
  end if;
  if v_code !~ '^[A-Z0-9]{4,16}$' then
    raise exception 'A referral code is 4 to 16 letters (A-Z) or digits.';
  end if;
  if exists (select 1 from profiles where referral_code = v_code and id is distinct from p_user_id) then
    raise exception 'This referral code is already used.';
  end if;
  return v_code;
end;
$$;

-- What an admin types into Admin > Referrals: '+237 6 90 00 00 01',
-- '00237690000001', '237690000001' or the Cameroon national '690000001'.
create or replace function public.referral_normalize_phone(p_phone text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
           when v ~ '^\+[0-9]{8,15}$' then v
           when v ~ '^00[0-9]{8,15}$' then '+' || substr(v, 3)
           when v ~ '^237[0-9]{9}$' then '+' || v
           when v ~ '^[0-9]{9}$' then '+237' || v
         end
    from (select regexp_replace(coalesce(p_phone, ''), '[[:space:]().-]', '', 'g') as v) as s;
$$;

-- '+237690000123' -> '+237 6•• ••• •23': the dial code, the first and the last
-- two digits of the national number.
create or replace function public.referral_mask_phone(p_phone text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_dial text;
  v_national text;
  v_masked text;
  v_n integer;
begin
  if v_digits = '' then
    return null;
  end if;

  select c.dial_code into v_dial
    from countries c
   where v_digits like c.dial_code || '%'
   order by length(c.dial_code) desc, c.sort_order
   limit 1;
  v_dial := coalesce(v_dial, left(v_digits, 3));
  v_national := substr(v_digits, length(v_dial) + 1);
  v_n := length(v_national);

  if v_n < 4 then
    return '+' || v_dial || ' ' || repeat('•', greatest(v_n, 1));
  end if;

  v_masked := left(v_national, 1) || repeat('•', v_n - 3) || right(v_national, 2);
  if v_n = 9 then
    v_masked := substr(v_masked, 1, 3) || ' ' || substr(v_masked, 4, 3) || ' ' || substr(v_masked, 7, 3);
  else
    v_masked := btrim(regexp_replace(v_masked, '(..)', '\1 ', 'g'));
  end if;
  return '+' || v_dial || ' ' || v_masked;
end;
$$;

-- The programme and the terms that apply to one account right now:
-- role 'user' -> customer settings; role 'ambassador' -> ambassador settings,
-- with the account's own block size / reward when an admin set them;
-- anything else (admins) -> no row.
create or replace function public.referral_program(p_user_id uuid)
returns table (kind text, enabled boolean, block_size integer, reward_cents bigint, is_repeat boolean)
language sql
stable
security definer
set search_path = public
as $$
  select 'ambassador'::text, s.ambassador_enabled,
         coalesce(p.ambassador_block_size, s.ambassador_block_size),
         coalesce(p.ambassador_reward_cents, s.ambassador_reward_cents),
         s.ambassador_repeat
    from profiles p
   cross join referral_settings s
   where p.id = p_user_id and s.id = 1 and p.role = 'ambassador'
  union all
  select 'customer'::text, s.customer_enabled, s.customer_block_size, s.customer_reward_cents, s.customer_repeat
    from profiles p
   cross join referral_settings s
   where p.id = p_user_id and s.id = 1 and p.role = 'user';
$$;

-- The number of the reward due now for p_count qualified members, or null:
-- due when p_count - (qualified count at the last reward of this kind, or 0)
-- >= p_block_size; with repeat off, only while no reward of this kind exists.
-- Volatile on purpose: it must see a reward paid earlier in the same transaction.
create or replace function public.referral_due_block(
  p_referrer uuid,
  p_kind text,
  p_count integer,
  p_block_size integer,
  p_repeat boolean
)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_last_block integer;
  v_last_count integer;
begin
  if p_block_size is null or p_block_size < 1 or p_count is null then
    return null;
  end if;

  select r.block_no, r.qualified_count into v_last_block, v_last_count
    from referral_rewards r
   where r.referrer_id = p_referrer and r.kind = p_kind
   order by r.block_no desc
   limit 1;

  if v_last_block is not null and not coalesce(p_repeat, false) then
    return null;
  end if;
  if p_count - coalesce(v_last_count, 0) < p_block_size then
    return null;
  end if;
  return coalesce(v_last_block, 0) + 1;
end;
$$;

-- The qualified count at which the next reward will be paid, or null when no
-- further reward will be (programme off, reward 0, repeat off and already
-- paid, or no programme). A reward that is already due is paid by the next
-- member who qualifies: p_count + 1.
create or replace function public.referral_next_reward_at(p_referrer uuid, p_count integer)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_prog record;
  v_last_block integer;
  v_last_count integer;
begin
  select * into v_prog from public.referral_program(p_referrer);
  if not found or not v_prog.enabled or v_prog.reward_cents <= 0 then
    return null;
  end if;

  select r.block_no, r.qualified_count into v_last_block, v_last_count
    from referral_rewards r
   where r.referrer_id = p_referrer and r.kind = v_prog.kind
   order by r.block_no desc
   limit 1;

  if v_last_block is not null and not v_prog.is_repeat then
    return null;
  end if;
  return greatest(coalesce(v_last_count, 0) + v_prog.block_size, coalesce(p_count, 0) + 1);
end;
$$;

-- Pay the referrer's due reward, if any. Idempotent: a second call finds the
-- block paid (and unique (referrer_id, kind, block_no) refuses it anyway).
-- Returns the reward paid, or null.
create or replace function public.referral_pay_due(p_referrer uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile record;
  v_prog record;
  v_count integer;
  v_block integer;
  v_reward_id uuid;
  v_balance bigint;
  v_new_balance bigint;
begin
  if p_referrer is null then
    return null;
  end if;

  perform pg_advisory_xact_lock(hashtext('nexis.referrals'), hashtext(p_referrer::text));

  select id, role, frozen into v_profile from profiles where id = p_referrer;
  if not found or v_profile.frozen then
    return null;
  end if;

  select * into v_prog from public.referral_program(p_referrer);
  if not found or not v_prog.enabled or v_prog.reward_cents <= 0 then
    return null;
  end if;

  select count(*)::int into v_count
    from profiles
   where referred_by = p_referrer and referral_qualified_at is not null;

  v_block := public.referral_due_block(p_referrer, v_prog.kind, v_count, v_prog.block_size, v_prog.is_repeat);
  if v_block is null then
    return null;
  end if;

  -- The profile row, then the wallet row: the order every money path uses.
  perform 1 from profiles where id = p_referrer for key share;
  select balance_cents into v_balance from wallets where user_id = p_referrer for update;
  if not found then
    return null;
  end if;

  insert into referral_rewards (referrer_id, kind, block_no, qualified_count, amount_cents)
  values (p_referrer, v_prog.kind, v_block, v_count, v_prog.reward_cents)
  on conflict (referrer_id, kind, block_no) do nothing
  returning id into v_reward_id;

  if v_reward_id is null then
    return null;
  end if;

  v_new_balance := v_balance + v_prog.reward_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_referrer;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_referrer, v_prog.reward_cents, v_new_balance, 'referral_reward', 'referral_rewards', v_reward_id::text);

  insert into audit_logs (admin_id, action, target_table, target_id, reason, after_data)
  values (null, 'referral_reward', 'referral_rewards', v_reward_id::text,
          'Referral reward (' || v_prog.kind || ', block ' || v_block || ', '
            || v_count || ' qualified members): ' || v_prog.reward_cents || ' cents',
          jsonb_build_object('referrer_id', p_referrer, 'kind', v_prog.kind, 'block_no', v_block,
                             'qualified_count', v_count, 'amount_cents', v_prog.reward_cents,
                             'balance_after_cents', v_new_balance));

  return jsonb_build_object('reward_id', v_reward_id, 'kind', v_prog.kind, 'block_no', v_block,
                            'qualified_count', v_count, 'amount_cents', v_prog.reward_cents);
end;
$$;

-- One credited deposit of a member: qualify them if it is their first one of
-- at least the minimum and passes the payer-number check, then pay the
-- referrer's due reward. Idempotent: an already-qualified member is left alone.
-- Returns {"status": not_referred | below_minimum | already_qualified |
-- payer_is_referrer | payer_already_used | qualified, ...}.
create or replace function public.referral_qualify(
  p_user_id uuid,
  p_deposit_id uuid,
  p_amount_cents bigint,
  p_payer_msisdn text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_referrer uuid;
  v_min bigint;
  v_payer text := nullif(btrim(coalesce(p_payer_msisdn, '')), '');
  v_reason text;
  v_reward jsonb;
begin
  select referred_by into v_referrer from profiles where id = p_user_id;
  if v_referrer is null then
    return jsonb_build_object('status', 'not_referred');
  end if;

  select qualifying_deposit_min_cents into v_min from referral_settings where id = 1;
  if p_amount_cents is null or p_amount_cents <= 0 or p_amount_cents < coalesce(v_min, 0) then
    return jsonb_build_object('status', 'below_minimum');
  end if;

  perform pg_advisory_xact_lock(hashtext('nexis.referrals'), hashtext(v_referrer::text));

  -- Re-read under the lock.
  if exists (select 1 from profiles where id = p_user_id and referral_qualified_at is not null) then
    return jsonb_build_object('status', 'already_qualified');
  end if;

  if v_payer is not null then
    if exists (select 1 from profiles where id = v_referrer and phone = v_payer) then
      v_reason := 'payer_is_referrer';
    elsif exists (select 1 from profiles
                   where referred_by = v_referrer and id <> p_user_id
                     and referral_qualified_at is not null
                     and referral_payer_msisdn = v_payer) then
      v_reason := 'payer_already_used';
    end if;
  end if;

  if v_reason is not null then
    insert into audit_logs (admin_id, action, target_table, target_id, reason, after_data)
    values (null, 'referral_not_qualified', 'profiles', p_user_id::text, v_reason,
            jsonb_build_object('referrer_id', v_referrer, 'deposit_id', p_deposit_id,
                               'amount_cents', p_amount_cents, 'payer_msisdn', v_payer));
    return jsonb_build_object('status', v_reason, 'referrer_id', v_referrer);
  end if;

  update profiles
     set referral_qualified_at = now(), referral_payer_msisdn = v_payer
   where id = p_user_id;

  v_reward := public.referral_pay_due(v_referrer);

  return jsonb_build_object('status', 'qualified', 'referrer_id', v_referrer, 'reward', v_reward);
end;
$$;

-- Called by every credit path (sms_credit_payment, approve_deposit) after the
-- deposit is in the ledger. Never raises: an error is written to audit_logs
-- and the deposit goes through.
create or replace function public.referral_on_deposit(
  p_user_id uuid,
  p_deposit_id uuid,
  p_amount_cents bigint,
  p_payer_msisdn text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Most deposits: nobody invited this member, or they qualified already.
  if not exists (select 1 from profiles
                  where id = p_user_id and referred_by is not null and referral_qualified_at is null) then
    return;
  end if;

  begin
    perform public.referral_qualify(p_user_id, p_deposit_id, p_amount_cents, p_payer_msisdn);
  exception when others then
    insert into audit_logs (admin_id, action, target_table, target_id, reason, after_data)
    values (null, 'referral_error', 'profiles', p_user_id::text, left(sqlerrm, 500),
            jsonb_build_object('deposit_id', p_deposit_id, 'amount_cents', p_amount_cents,
                               'payer_msisdn', p_payer_msisdn, 'sqlstate', sqlstate));
  end;
end;
$$;


-- ============================================================
-- 7. CREDIT A PAYMENT TO A USER (replaces 0004; same signature and result)
-- The 0004 version unchanged, plus the referral step after the payment is
-- marked credited.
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

  -- 0019: a referred member may qualify (payer number from the SMS).
  perform public.referral_on_deposit(p_user_id, v_deposit_id, v_payment.amount_cents, v_payment.payer_msisdn);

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
-- 8. APPROVE DEPOSIT (replaces 0002; same signature)
-- The 0002 version unchanged, plus the referral step (a manual deposit has no
-- payer number).
-- ============================================================
create or replace function public.approve_deposit(
  p_deposit_id uuid,
  p_admin_id uuid default null  -- ignored; the admin is auth.uid()
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid := auth.uid();
  v_deposit record;
  v_balance bigint;
  v_new_balance bigint;
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  select * into v_deposit from deposits where id = p_deposit_id for update;
  if not found then raise exception 'Deposit not found.'; end if;
  if v_deposit.status <> 'pending' then raise exception 'Deposit already reviewed.'; end if;

  select balance_cents into v_balance from wallets where user_id = v_deposit.user_id for update;
  v_new_balance := v_balance + v_deposit.amount_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = v_deposit.user_id;

  update deposits set status = 'approved', reviewed_by = v_admin, reviewed_at = now()
   where id = p_deposit_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (v_deposit.user_id, v_deposit.amount_cents, v_new_balance, 'deposit', 'deposits', p_deposit_id::text);

  -- 0019: a referred member may qualify.
  perform public.referral_on_deposit(v_deposit.user_id, p_deposit_id, v_deposit.amount_cents, null);

  insert into audit_logs (admin_id, action, target_table, target_id, reason)
  values (v_admin, 'approve_deposit', 'deposits', p_deposit_id::text,
          'Approved deposit of ' || v_deposit.amount_cents || ' cents');
end;
$$;


-- ============================================================
-- 9. SIGN-UP (replaces 0012)
-- The 0012 version unchanged, plus the invite code: raw_user_meta_data.ref,
-- spaces removed and upper-cased. A code that matches a profile sets
-- referred_by / referred_at; anything else is ignored, and the lookup can
-- never make the sign-up fail.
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
  v_ref text;
  v_referrer uuid;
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

  -- 0019: /register?ref=CODE.
  begin
    v_ref := public.referral_clean_code(new.raw_user_meta_data->>'ref');
    if v_ref ~ '^[A-Z0-9]{4,16}$' then
      select p.id into v_referrer from profiles p where p.referral_code = v_ref and p.id <> new.id;
    end if;
  exception when others then
    v_referrer := null;
  end;

  insert into public.profiles (id, email, phone, full_name, country_iso, referred_by, referred_at)
  values (
    new.id,
    coalesce(new.email, ''),
    v_phone,
    new.raw_user_meta_data->>'full_name',
    v_country_iso,
    v_referrer,
    case when v_referrer is not null then now() end
  );

  insert into public.wallets (user_id) values (new.id);

  return new;
end;
$$;


-- ============================================================
-- 10. REQUEST WITHDRAWAL (replaces 0017; same signature)
-- The 0017 version unchanged, except:
--   * ambassadors are not asked for a deposit of their own before their first
--     withdrawal (their money comes from referral rewards);
--   * the per-account limits of section 6: blocked (hint withdrawals_blocked),
--     own maximum per request replacing the global one (user_max_exceeded),
--     daily cap per Cameroon day (user_daily_max_exceeded).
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
  v_today_cents bigint;
  v_local timestamp := now() at time zone 'Africa/Douala';
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  if not exists (select 1 from feature_flags where key = 'withdrawals_enabled' and enabled) then
    raise exception 'Withdrawals are currently disabled.';
  end if;

  select * into v_rules from withdrawal_rules where id = 1;
  select * into v_profile from profiles where id = p_user_id;
  if v_profile.frozen then raise exception 'Your account is frozen.'; end if;
  -- 0019: an admin blocked this account's withdrawals (the reason stays admin-only).
  if v_profile.withdrawals_blocked then
    raise exception 'Withdrawals are not available on this account. Please contact support.'
      using hint = 'withdrawals_blocked';
  end if;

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
  -- 0019: an account's own maximum per request, when an admin set one,
  -- replaces the global maximum.
  if v_profile.withdrawal_max_cents is not null then
    if p_amount_cents > v_profile.withdrawal_max_cents then
      raise exception 'The most you can withdraw at once is %.', public.sms_fcfa(v_profile.withdrawal_max_cents)
        using hint = 'user_max_exceeded',
              detail = jsonb_build_object('limit_cents', v_profile.withdrawal_max_cents)::text;
    end if;
  elsif p_amount_cents > v_rules.max_cents then
    raise exception 'Above maximum withdrawal.';
  end if;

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
  -- 0019: except an ambassador's, whose money comes from referral rewards.
  if v_profile.role <> 'ambassador'
     and not exists (select 1 from deposits where user_id = p_user_id and status = 'approved') then
    raise exception 'Make a deposit before your first withdrawal.' using hint = 'deposit_required';
  end if;

  -- Lock the wallet before reading the 30-day total (and the balance below).
  select balance_cents into v_balance from wallets where user_id = p_user_id for update;

  -- 0019: the account's daily cap, per Cameroon day (Africa/Douala), counts
  -- requested, approved and paid withdrawals plus this one. Read after the
  -- wallet lock, so two requests cannot both slip under it.
  if v_profile.withdrawal_daily_max_cents is not null then
    select coalesce(sum(amount_cents), 0) into v_today_cents
      from withdrawals
     where user_id = p_user_id
       and status in ('requested', 'approved', 'paid')
       and created_at >= (date_trunc('day', v_local) at time zone 'Africa/Douala');
    if v_today_cents + p_amount_cents > v_profile.withdrawal_daily_max_cents then
      raise exception 'Your daily withdrawal limit is %; % is left today.',
        public.sms_fcfa(v_profile.withdrawal_daily_max_cents),
        public.sms_fcfa(greatest(v_profile.withdrawal_daily_max_cents - v_today_cents, 0))
        using hint = 'user_daily_max_exceeded',
              detail = jsonb_build_object(
                'limit_cents', v_profile.withdrawal_daily_max_cents,
                'remaining_cents', greatest(v_profile.withdrawal_daily_max_cents - v_today_cents, 0))::text;
    end if;
  end if;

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
-- 11. USER RPCs (each checks p_user_id = auth.uid())
-- ============================================================

-- The referral page's numbers. program_enabled / block_size / reward_cents /
-- repeat are the terms that apply to the caller (customer settings for 'user';
-- ambassador settings, or the ambassador's own block size / reward, for
-- 'ambassador'; an admin sees the customer figures with program_enabled false).
-- next_reward_at = the qualified count at which the next reward is paid, or
-- null when no further reward will be paid.
create or replace function public.get_my_referral_summary(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile record;
  v_settings record;
  v_prog record;
  v_has_prog boolean;
  v_invited integer;
  v_qualified integer;
  v_rewards_count integer;
  v_rewards_total bigint;
begin
  if p_user_id is null or p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select id, role, referral_code into v_profile from profiles where id = p_user_id;
  if not found then raise exception 'Profile not found.'; end if;

  select * into v_settings from referral_settings where id = 1;
  select * into v_prog from public.referral_program(p_user_id);
  v_has_prog := found;

  select count(*)::int, (count(*) filter (where referral_qualified_at is not null))::int
    into v_invited, v_qualified
    from profiles
   where referred_by = p_user_id;

  select count(*)::int, coalesce(sum(amount_cents), 0)::bigint
    into v_rewards_count, v_rewards_total
    from referral_rewards
   where referrer_id = p_user_id;

  return jsonb_build_object(
    'code', v_profile.referral_code,
    'role', v_profile.role,
    'program_enabled', coalesce(v_has_prog and v_prog.enabled, false),
    'block_size', coalesce(v_prog.block_size, v_settings.customer_block_size),
    'reward_cents', coalesce(v_prog.reward_cents, v_settings.customer_reward_cents),
    'repeat', coalesce(v_prog.is_repeat, v_settings.customer_repeat),
    'invited_count', v_invited,
    'qualified_count', v_qualified,
    'rewards_count', v_rewards_count,
    'rewards_total_cents', v_rewards_total,
    'next_reward_at', public.referral_next_reward_at(p_user_id, v_qualified),
    'min_deposit_cents', v_settings.qualifying_deposit_min_cents
  );
end;
$$;

-- The people the caller invited: first name only and a masked number.
create or replace function public.get_my_referrals(p_user_id uuid)
returns table (member_label text, phone_masked text, joined_at timestamptz, qualified_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if p_user_id is null or p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  return query
    select nullif(split_part(regexp_replace(btrim(coalesce(m.full_name, '')), '\s+', ' ', 'g'), ' ', 1), ''),
           public.referral_mask_phone(m.phone),
           m.created_at,
           m.referral_qualified_at
      from profiles m
     where m.referred_by = p_user_id
     order by m.created_at desc, m.id
     limit 200;
end;
$$;

create or replace function public.get_my_referral_rewards(p_user_id uuid)
returns table (created_at timestamptz, kind text, block_no integer, qualified_count integer, amount_cents bigint)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if p_user_id is null or p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  return query
    select r.created_at, r.kind, r.block_no, r.qualified_count, r.amount_cents
      from referral_rewards r
     where r.referrer_id = p_user_id
     order by r.created_at desc, r.block_no desc;
end;
$$;


-- ============================================================
-- 12. ADMIN RPCs (each checks is_admin(); writes audit_logs)
-- ============================================================
create or replace function public.admin_list_ambassadors()
returns table (
  user_id uuid,
  full_name text,
  phone text,
  referral_code text,
  invited_count integer,
  qualified_count integer,
  rewards_total_cents bigint,
  balance_cents bigint,
  became_ambassador_at timestamptz,
  custom_block_size integer,      -- null = referral_settings.ambassador_block_size
  custom_reward_cents bigint      -- null = referral_settings.ambassador_reward_cents
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  return query
    select p.id, p.full_name, p.phone, p.referral_code,
           (select count(*)::int from profiles m where m.referred_by = p.id),
           (select count(*)::int from profiles m where m.referred_by = p.id and m.referral_qualified_at is not null),
           (select coalesce(sum(r.amount_cents), 0)::bigint from referral_rewards r where r.referrer_id = p.id),
           coalesce(w.balance_cents, 0)::bigint,
           p.ambassador_since,
           p.ambassador_block_size,
           p.ambassador_reward_cents
      from profiles p
      left join wallets w on w.user_id = p.id
     where p.role = 'ambassador'
     order by p.ambassador_since desc nulls last, p.created_at desc;
end;
$$;

-- Find the account by phone ('+237...' or Cameroon national digits), make it an
-- ambassador (p_enabled true) or a customer again (false). Never touches an
-- admin. p_code, when given, becomes the account's referral code.
create or replace function public.admin_set_ambassador(
  p_phone text,
  p_enabled boolean,
  p_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := public.referral_normalize_phone(p_phone);
  v_profile record;
  v_code text;
  v_role text;
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;
  if p_enabled is null then raise exception 'Choose on or off.'; end if;
  if v_phone is null then
    raise exception 'Enter a valid phone number, for example +237 6XX XXX XXX.';
  end if;

  select id, role, referral_code into v_profile from profiles where phone = v_phone for update;
  if not found then raise exception 'No account uses this phone number.'; end if;
  if v_profile.role = 'admin' then raise exception 'An admin account cannot be an ambassador.'; end if;

  v_code := public.referral_valid_code(p_code, v_profile.id);
  v_role := case when p_enabled then 'ambassador' else 'user' end;

  begin
    update profiles
       set role = v_role, referral_code = coalesce(v_code, referral_code)
     where id = v_profile.id
    returning referral_code into v_code;
  exception when unique_violation then
    raise exception 'This referral code is already used.';
  end;

  insert into audit_logs (admin_id, action, target_table, target_id, reason, before_data, after_data)
  values (auth.uid(),
          case when p_enabled then 'set_ambassador' else 'remove_ambassador' end,
          'profiles', v_profile.id::text,
          case when p_enabled then 'Ambassador on' else 'Ambassador off' end,
          jsonb_build_object('role', v_profile.role, 'referral_code', v_profile.referral_code),
          jsonb_build_object('role', v_role, 'referral_code', v_code));

  return jsonb_build_object('user_id', v_profile.id, 'role', v_role, 'referral_code', v_code);
end;
$$;

-- p_code null or blank = a new random code.
create or replace function public.admin_set_referral_code(p_user_id uuid, p_code text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old text;
  v_code text;
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  select referral_code into v_old from profiles where id = p_user_id for update;
  if not found then raise exception 'User not found.'; end if;

  v_code := coalesce(public.referral_valid_code(p_code, p_user_id), public.referral_new_code());
  if v_code = v_old then
    return v_code;
  end if;

  begin
    update profiles set referral_code = v_code where id = p_user_id;
  exception when unique_violation then
    raise exception 'This referral code is already used.';
  end;

  insert into audit_logs (admin_id, action, target_table, target_id, reason, before_data, after_data)
  values (auth.uid(), 'set_referral_code', 'profiles', p_user_id::text,
          'Referral code ' || v_old || ' -> ' || v_code,
          jsonb_build_object('referral_code', v_old),
          jsonb_build_object('referral_code', v_code));

  return v_code;
end;
$$;

create or replace function public.admin_update_referral_settings(
  p_customer_enabled boolean,
  p_customer_block_size integer,
  p_customer_reward_cents bigint,
  p_customer_repeat boolean,
  p_ambassador_enabled boolean,
  p_ambassador_block_size integer,
  p_ambassador_reward_cents bigint,
  p_ambassador_repeat boolean,
  p_qualifying_deposit_min_cents bigint
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before jsonb;
  v_after jsonb;
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  if p_customer_enabled is null or p_customer_block_size is null or p_customer_reward_cents is null
     or p_customer_repeat is null or p_ambassador_enabled is null or p_ambassador_block_size is null
     or p_ambassador_reward_cents is null or p_ambassador_repeat is null
     or p_qualifying_deposit_min_cents is null then
    raise exception 'Fill in every referral setting.';
  end if;
  if p_customer_block_size not between 1 and 1000 or p_ambassador_block_size not between 1 and 1000 then
    raise exception 'A block is 1 to 1 000 qualified members.';
  end if;
  if p_customer_reward_cents not between 0 and 10000000 or p_ambassador_reward_cents not between 0 and 10000000 then
    raise exception 'A reward is 0 to 100 000 FCFA.';
  end if;
  if p_qualifying_deposit_min_cents < 0 then
    raise exception 'The qualifying deposit cannot be negative.';
  end if;

  select to_jsonb(s) - 'updated_at' - 'updated_by' into v_before from referral_settings s where id = 1;

  update referral_settings
     set customer_enabled = p_customer_enabled,
         customer_block_size = p_customer_block_size,
         customer_reward_cents = p_customer_reward_cents,
         customer_repeat = p_customer_repeat,
         ambassador_enabled = p_ambassador_enabled,
         ambassador_block_size = p_ambassador_block_size,
         ambassador_reward_cents = p_ambassador_reward_cents,
         ambassador_repeat = p_ambassador_repeat,
         qualifying_deposit_min_cents = p_qualifying_deposit_min_cents,
         updated_at = now(),
         updated_by = auth.uid()
   where id = 1;

  select to_jsonb(s) - 'updated_at' - 'updated_by' into v_after from referral_settings s where id = 1;

  insert into audit_logs (admin_id, action, target_table, target_id, reason, before_data, after_data)
  values (auth.uid(), 'update_referral_settings', 'referral_settings', '1', 'Referral settings updated',
          v_before, v_after);
end;
$$;

create or replace function public.admin_list_referrals(p_referrer_id uuid)
returns table (
  user_id uuid,
  full_name text,
  phone text,
  joined_at timestamptz,
  qualified_at timestamptz,
  first_deposit_cents bigint
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  return query
    select m.id, m.full_name, m.phone, m.created_at, m.referral_qualified_at,
           -- The first credited deposit (ledger order), qualifying or not.
           (select l.amount_cents
              from ledger_entries l
             where l.user_id = m.id and l.entry_type = 'deposit'
             order by l.id
             limit 1)
      from profiles m
     where m.referred_by = p_referrer_id
     order by m.created_at desc, m.id;
end;
$$;


-- One ambassador's own terms. Null = the referral_settings value (so
-- (null, null) goes back to the defaults). Rewards already paid stay paid; the
-- next one is counted from the last one with these terms.
create or replace function public.admin_set_ambassador_terms(
  p_user_id uuid,
  p_block_size integer,
  p_reward_cents bigint
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile record;
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  if p_block_size is not null and p_block_size not between 1 and 1000 then
    raise exception 'A block is 1 to 1 000 qualified members.';
  end if;
  if p_reward_cents is not null and p_reward_cents not between 0 and 10000000 then
    raise exception 'A reward is 0 to 100 000 FCFA.';
  end if;

  select id, role, ambassador_block_size, ambassador_reward_cents into v_profile
    from profiles where id = p_user_id for update;
  if not found then raise exception 'User not found.'; end if;
  if v_profile.role <> 'ambassador' then raise exception 'This account is not an ambassador.'; end if;

  update profiles
     set ambassador_block_size = p_block_size, ambassador_reward_cents = p_reward_cents
   where id = p_user_id;

  insert into audit_logs (admin_id, action, target_table, target_id, reason, before_data, after_data)
  values (auth.uid(), 'set_ambassador_terms', 'profiles', p_user_id::text,
          'Ambassador terms: ' || coalesce(p_block_size::text, 'default') || ' members, '
            || coalesce(p_reward_cents::text || ' cents', 'default reward'),
          jsonb_build_object('ambassador_block_size', v_profile.ambassador_block_size,
                             'ambassador_reward_cents', v_profile.ambassador_reward_cents),
          jsonb_build_object('ambassador_block_size', p_block_size,
                             'ambassador_reward_cents', p_reward_cents));
end;
$$;

-- Any account's withdrawal limits (customers, ambassadors, admins). Null
-- maximums = no per-account limit (the global rules apply). The reason is an
-- admin-only note (withdrawal_block_notes); blank = none.
create or replace function public.admin_set_withdrawal_limits(
  p_user_id uuid,
  p_blocked boolean,
  p_reason text,
  p_max_cents bigint,
  p_daily_max_cents bigint
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile record;
  v_old_reason text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  if p_blocked is null then raise exception 'Choose whether withdrawals are blocked.'; end if;
  if (p_max_cents is not null and p_max_cents < 0) or (p_daily_max_cents is not null and p_daily_max_cents < 0) then
    raise exception 'A withdrawal limit cannot be negative.';
  end if;
  if char_length(v_reason) > 500 then
    raise exception 'Keep the reason under 500 characters.';
  end if;

  select id, withdrawals_blocked, withdrawal_max_cents, withdrawal_daily_max_cents into v_profile
    from profiles where id = p_user_id for update;
  if not found then raise exception 'User not found.'; end if;
  select reason into v_old_reason from withdrawal_block_notes where user_id = p_user_id;

  update profiles
     set withdrawals_blocked = p_blocked,
         withdrawal_max_cents = p_max_cents,
         withdrawal_daily_max_cents = p_daily_max_cents
   where id = p_user_id;

  insert into withdrawal_block_notes (user_id, reason, updated_at, updated_by)
  values (p_user_id, v_reason, now(), auth.uid())
  on conflict (user_id) do update
    set reason = excluded.reason, updated_at = excluded.updated_at, updated_by = excluded.updated_by;

  insert into audit_logs (admin_id, action, target_table, target_id, reason, before_data, after_data)
  values (auth.uid(), 'set_withdrawal_limits', 'profiles', p_user_id::text,
          case when p_blocked then 'Withdrawals blocked' else 'Withdrawal limits updated' end,
          jsonb_build_object('withdrawals_blocked', v_profile.withdrawals_blocked,
                             'withdrawal_block_reason', v_old_reason,
                             'withdrawal_max_cents', v_profile.withdrawal_max_cents,
                             'withdrawal_daily_max_cents', v_profile.withdrawal_daily_max_cents),
          jsonb_build_object('withdrawals_blocked', p_blocked,
                             'withdrawal_block_reason', v_reason,
                             'withdrawal_max_cents', p_max_cents,
                             'withdrawal_daily_max_cents', p_daily_max_cents));
end;
$$;

create or replace function public.admin_get_user_limits(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile record;
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  select id, role, withdrawals_blocked, withdrawal_max_cents, withdrawal_daily_max_cents,
         ambassador_block_size, ambassador_reward_cents
    into v_profile
    from profiles where id = p_user_id;
  if not found then raise exception 'User not found.'; end if;

  return jsonb_build_object(
    'withdrawals_blocked', v_profile.withdrawals_blocked,
    'withdrawal_block_reason', (select n.reason from withdrawal_block_notes n where n.user_id = p_user_id),
    'withdrawal_max_cents', v_profile.withdrawal_max_cents,
    'withdrawal_daily_max_cents', v_profile.withdrawal_daily_max_cents,
    'ambassador_block_size', v_profile.ambassador_block_size,
    'ambassador_reward_cents', v_profile.ambassador_reward_cents,
    'role', v_profile.role
  );
end;
$$;


-- ============================================================
-- 13. PERMISSIONS
-- Supabase grants EXECUTE on new functions to anon and authenticated by
-- default, so every internal one is revoked from them explicitly.
-- (create or replace keeps the grants of the functions replaced above:
-- sms_credit_payment stays service-role only; approve_deposit and
-- request_withdrawal stay signed-in only. Restated here.)
-- ============================================================
revoke execute on function public.referral_new_code() from public, anon, authenticated;
revoke execute on function public.profiles_referral_defaults() from public, anon, authenticated;
revoke execute on function public.profiles_referral_guard() from public, anon, authenticated;
revoke execute on function public.referral_clean_code(text) from public, anon, authenticated;
revoke execute on function public.referral_valid_code(text, uuid) from public, anon, authenticated;
revoke execute on function public.referral_normalize_phone(text) from public, anon, authenticated;
revoke execute on function public.referral_mask_phone(text) from public, anon, authenticated;
revoke execute on function public.referral_program(uuid) from public, anon, authenticated;
revoke execute on function public.referral_next_reward_at(uuid, integer) from public, anon, authenticated;
revoke execute on function public.referral_due_block(uuid, text, integer, integer, boolean) from public, anon, authenticated;
revoke execute on function public.referral_pay_due(uuid) from public, anon, authenticated;
revoke execute on function public.referral_qualify(uuid, uuid, bigint, text) from public, anon, authenticated;
revoke execute on function public.referral_on_deposit(uuid, uuid, bigint, text) from public, anon, authenticated;

revoke execute on function public.sms_credit_payment(uuid, uuid) from public, anon, authenticated;
grant execute on function public.sms_credit_payment(uuid, uuid) to service_role;

revoke execute on function public.approve_deposit(uuid, uuid) from public, anon;
revoke execute on function public.request_withdrawal(uuid, bigint, bigint, text, text, text) from public, anon;
revoke execute on function public.get_my_referral_summary(uuid) from public, anon;
revoke execute on function public.get_my_referrals(uuid) from public, anon;
revoke execute on function public.get_my_referral_rewards(uuid) from public, anon;
revoke execute on function public.admin_list_ambassadors() from public, anon;
revoke execute on function public.admin_set_ambassador(text, boolean, text) from public, anon;
revoke execute on function public.admin_set_referral_code(uuid, text) from public, anon;
revoke execute on function public.admin_update_referral_settings(boolean, integer, bigint, boolean, boolean, integer, bigint, boolean, bigint) from public, anon;
revoke execute on function public.admin_list_referrals(uuid) from public, anon;
revoke execute on function public.admin_set_ambassador_terms(uuid, integer, bigint) from public, anon;
revoke execute on function public.admin_set_withdrawal_limits(uuid, boolean, text, bigint, bigint) from public, anon;
revoke execute on function public.admin_get_user_limits(uuid) from public, anon;

grant execute on function public.approve_deposit(uuid, uuid) to authenticated;
grant execute on function public.request_withdrawal(uuid, bigint, bigint, text, text, text) to authenticated;
grant execute on function public.get_my_referral_summary(uuid) to authenticated;
grant execute on function public.get_my_referrals(uuid) to authenticated;
grant execute on function public.get_my_referral_rewards(uuid) to authenticated;
grant execute on function public.admin_list_ambassadors() to authenticated;
grant execute on function public.admin_set_ambassador(text, boolean, text) to authenticated;
grant execute on function public.admin_set_referral_code(uuid, text) to authenticated;
grant execute on function public.admin_update_referral_settings(boolean, integer, bigint, boolean, boolean, integer, bigint, boolean, bigint) to authenticated;
grant execute on function public.admin_list_referrals(uuid) to authenticated;
grant execute on function public.admin_set_ambassador_terms(uuid, integer, bigint) to authenticated;
grant execute on function public.admin_set_withdrawal_limits(uuid, boolean, text, bigint, bigint) to authenticated;
grant execute on function public.admin_get_user_limits(uuid) to authenticated;
