-- Nexis Invest — complete database setup
-- Run this entire file once in the Supabase SQL Editor (on an empty project), then click RUN.
-- Then run seed_admin.sql (kept locally, not in git) to create the owner's admin account.
-- Combines migrations 0001 (schema), 0002 (core RPCs), 0003 (casino RPCs),
-- 0004 (Mobile Money SMS payments + deposit requests), 0005 (responsible gambling limits),
-- 0006 (tap-to-pay USSD codes), 0007 (machine categories + admin delete),
-- 0008 (site settings), 0009 (Data API grants), 0010 (countries + per-country payment methods),
-- 0011 (withdrawals per country), 0012 (payment security), 0013 (video watch time + daily caps), 0014 (casino seed commitment + money wheel),
-- 0015 (announcement ticker: expiry, kind, priority, audience in the read policy),
-- 0016 (dashboard flyers + the public "flyers" Storage bucket),
-- 0017 (payment hardening: daily auto-credit caps, SMS balance check, withdrawal schedule),
-- 0018 (automatic daily payouts with pg_cron),
-- 0019 (referral programme: invite codes, ambassadors, referral rewards, per-account withdrawal limits).
-- 0020 ("Connect a phone": one-time pairing codes for the SMS forwarder app),
-- 0021 (daily casino cashback: the admin sets the share of the day's casino profit the
--       house keeps, the rest goes back to that day's losing players; bets 100-50 000 FCFA).
-- Generated from supabase/migrations — edit those files, then regenerate this one.

-- ============================================================
-- 0001_init.sql
-- ============================================================
-- Nexis Invest core schema. Money is stored as integer cents (bigint).
-- Money tables are read-only for users; all writes go through security-definer
-- functions added in later migrations.

create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  phone text,
  full_name text,
  role text not null default 'user' check (role in ('user', 'admin')),
  kyc_status text not null default 'none' check (kyc_status in ('none', 'pending', 'verified', 'rejected')),
  frozen boolean not null default false,
  casino_daily_loss_limit_cents bigint check (casino_daily_loss_limit_cents is null or casino_daily_loss_limit_cents > 0),
  casino_self_excluded_until timestamptz,
  created_at timestamptz not null default now()
);

create table public.wallets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  balance_cents bigint not null default 0 check (balance_cents >= 0),
  updated_at timestamptz not null default now()
);

create table public.ledger_entries (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_cents bigint not null,
  balance_after_cents bigint not null check (balance_after_cents >= 0),
  entry_type text not null check (entry_type in (
    'deposit', 'withdrawal', 'withdrawal_fee', 'withdrawal_refund', 'machine_purchase', 'machine_payout', 'machine_capital_return',
    'video_reward', 'task_reward', 'casino_stake', 'casino_win', 'promo_bonus', 'admin_adjustment'
  )),
  ref_type text,
  ref_id text,
  created_at timestamptz not null default now()
);

create table public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.feature_flags (key, enabled) values
  ('real_money_enabled', false),
  ('casino_enabled', false),
  ('withdrawals_enabled', false),
  ('maintenance_mode', false);

-- How money moves in and out. Admin fills in the merchant numbers in Admin > Settings;
-- the deposit page only shows a method's payment details once account_number is set.
-- Methods are admin-managed and per country (country_iso is added in 0010, once the
-- countries table exists). code is a stable id such as 'mtn_momo' or 'orange_money_ci';
-- operator says which network it is, so SMS parsing and logos work for any code.
create table public.payment_methods (
  code text primary key check (code ~ '^[a-z0-9_]{2,40}$'),
  operator text not null check (operator in ('mtn', 'orange', 'moov', 'wave', 'free', 'airtel', 'bank')),
  label text not null,
  account_number text not null default '',
  account_name text not null default '',
  instructions text not null default '',
  deposits_enabled boolean not null default true,
  withdrawals_enabled boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

insert into public.payment_methods (code, operator, label, instructions, withdrawals_enabled, sort_order) values
  ('mtn_momo', 'mtn', 'MTN MoMo',
   'Send the exact amount to the MoMo number below and put your reference code in the transfer note.', true, 1),
  ('orange_money', 'orange', 'Orange Money',
   'Send the exact amount to the Orange Money number below and put your reference code in the transfer note.', true, 2),
  ('bank_transfer', 'bank', 'Bank transfer',
   'Make a bank transfer to the account below and use your reference code as the payment reference.', false, 3);

create table public.deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  method text not null references public.payment_methods(code),
  reference text not null unique,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.machines (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'solar' check (category in ('solar', 'wind', 'hydro', 'biogas')),
  description text not null default '',
  price_cents bigint not null check (price_cents > 0),
  rate_bps integer not null check (rate_bps >= 0),
  period_days integer not null check (period_days > 0),
  -- Fixed term: payouts stop after term_cycles, and the last one returns the capital.
  term_cycles integer not null default 12 check (term_cycles > 0),
  max_per_user integer not null default 1 check (max_per_user > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.user_machines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  machine_id uuid not null references public.machines(id),
  price_paid_cents bigint not null check (price_paid_cents > 0),
  rate_bps integer not null check (rate_bps >= 0),
  period_days integer not null check (period_days > 0),
  term_cycles integer not null check (term_cycles > 0),
  cycles_paid integer not null default 0 check (cycles_paid >= 0),
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  started_at timestamptz not null default now(),
  next_payout_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.payout_batches (
  id uuid primary key default gen_random_uuid(),
  payout_date date not null unique,
  status text not null default 'draft' check (status in ('draft', 'confirmed')),
  total_cents bigint not null default 0 check (total_cents >= 0),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.payout_batches(id) on delete cascade,
  user_machine_id uuid not null references public.user_machines(id),
  user_id uuid not null references public.profiles(id),
  payout_date date not null,
  amount_cents bigint not null check (amount_cents > 0),
  principal_cents bigint not null default 0 check (principal_cents >= 0),
  created_at timestamptz not null default now(),
  unique (user_machine_id, payout_date)
);

create table public.withdrawal_rules (
  id integer primary key default 1 check (id = 1),
  min_cents bigint not null default 1000 check (min_cents >= 0),
  max_cents bigint not null default 1000000 check (max_cents >= min_cents),
  fee_bps integer not null default 500 check (fee_bps between 0 and 10000),
  flat_fee_cents bigint not null default 0 check (flat_fee_cents >= 0),
  lock_days integer not null default 0 check (lock_days >= 0),
  kyc_threshold_cents bigint not null default 0 check (kyc_threshold_cents >= 0),
  allowed_weekdays smallint[] not null default '{1,2,3,4,5,6,7}',
  conditions_text text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.withdrawal_rules (id) values (1);

create table public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  fee_cents bigint not null default 0 check (fee_cents >= 0),
  net_cents bigint not null check (net_cents >= 0),
  payout_method text not null references public.payment_methods(code),
  payout_account text not null,
  promo_id uuid,
  status text not null default 'requested' check (status in ('requested', 'approved', 'paid', 'rejected')),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (net_cents = amount_cents - fee_cents)
);

create table public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code)),
  kind text not null check (kind in ('fee_waiver', 'bonus_credit')),
  waiver_bps integer not null default 0 check (waiver_bps between 0 and 10000),
  bonus_cents bigint not null default 0 check (bonus_cents >= 0),
  max_uses integer check (max_uses is null or max_uses > 0),
  uses integer not null default 0 check (uses >= 0),
  expires_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.withdrawals
  add constraint withdrawals_promo_id_fkey foreign key (promo_id) references public.promo_codes(id);

create table public.promo_redemptions (
  id uuid primary key default gen_random_uuid(),
  promo_id uuid not null references public.promo_codes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (promo_id, user_id)
);

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  url text not null,
  duration_sec integer not null check (duration_sec > 0),
  reward_cents bigint not null check (reward_cents > 0),
  daily_cap integer not null default 5 check (daily_cap > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.video_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  rewarded boolean not null default false,
  unique (user_id, video_id)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  reward_cents bigint not null check (reward_cents > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.task_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, task_id)
);

create table public.casino_games (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  house_edge_bps integer not null check (house_edge_bps between 0 and 5000),
  min_bet_cents bigint not null check (min_bet_cents > 0),
  max_bet_cents bigint not null,
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  check (max_bet_cents >= min_bet_cents)
);

create table public.casino_rounds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_id uuid not null references public.casino_games(id),
  stake_cents bigint not null check (stake_cents > 0),
  payout_cents bigint not null default 0 check (payout_cents >= 0),
  server_seed_hash text not null,
  server_seed text,
  client_seed text not null,
  nonce integer not null check (nonce >= 0),
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  publish_at timestamptz not null default now(),
  audience text not null default 'all' check (audience in ('all', 'machine_holders')),
  dismissible boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  admin_id uuid references public.profiles(id),
  action text not null,
  target_table text not null,
  target_id text,
  reason text,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

create index ledger_entries_user_created_idx on public.ledger_entries (user_id, created_at desc);
create index deposits_status_idx on public.deposits (status);
create index withdrawals_status_idx on public.withdrawals (status);
create index user_machines_user_idx on public.user_machines (user_id);
create index user_machines_due_idx on public.user_machines (status, next_payout_at);
create index casino_rounds_user_created_idx on public.casino_rounds (user_id, created_at desc);
create index audit_logs_created_idx on public.audit_logs (created_at desc);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

-- Replaced in 0010_countries.sql, which also sets profiles.country_iso from the
-- phone's dial code and refuses sign-ups from countries that are not enabled.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, phone, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    new.raw_user_meta_data->>'phone',
    new.raw_user_meta_data->>'full_name'
  );

  insert into public.wallets (user_id) values (new.id);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.wallets enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.feature_flags enable row level security;
alter table public.payment_methods enable row level security;
alter table public.deposits enable row level security;
alter table public.machines enable row level security;
alter table public.user_machines enable row level security;
alter table public.payout_batches enable row level security;
alter table public.payouts enable row level security;
alter table public.withdrawal_rules enable row level security;
alter table public.withdrawals enable row level security;
alter table public.promo_codes enable row level security;
alter table public.promo_redemptions enable row level security;
alter table public.videos enable row level security;
alter table public.video_views enable row level security;
alter table public.tasks enable row level security;
alter table public.task_completions enable row level security;
alter table public.casino_games enable row level security;
alter table public.casino_rounds enable row level security;
alter table public.announcements enable row level security;
alter table public.audit_logs enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy wallets_select on public.wallets for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy ledger_select on public.ledger_entries for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy feature_flags_select on public.feature_flags for select to authenticated
  using (true);
create policy feature_flags_admin_write on public.feature_flags for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy payment_methods_select on public.payment_methods for select to authenticated
  using (true);
create policy payment_methods_admin_update on public.payment_methods for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy deposits_select on public.deposits for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy deposits_insert_pending on public.deposits for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending');
create policy deposits_admin_write on public.deposits for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy machines_select on public.machines for select to authenticated
  using (active or public.is_admin());
-- The public landing page lists active machines and their current rates.
create policy machines_public_select on public.machines for select to anon
  using (active);
create policy machines_admin_write on public.machines for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy user_machines_select on public.user_machines for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy payout_batches_admin on public.payout_batches for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy payouts_select on public.payouts for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy payouts_admin_write on public.payouts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy withdrawal_rules_select on public.withdrawal_rules for select to authenticated
  using (true);
create policy withdrawal_rules_admin_write on public.withdrawal_rules for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy withdrawals_select on public.withdrawals for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy withdrawals_admin_write on public.withdrawals for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy promo_codes_admin on public.promo_codes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy promo_redemptions_select on public.promo_redemptions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy videos_select on public.videos for select to authenticated
  using (active or public.is_admin());
create policy videos_admin_write on public.videos for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy video_views_select on public.video_views for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy tasks_select on public.tasks for select to authenticated
  using (active or public.is_admin());
create policy tasks_admin_write on public.tasks for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy task_completions_select on public.task_completions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy casino_games_select on public.casino_games for select to authenticated
  using (enabled or public.is_admin());
create policy casino_games_admin_write on public.casino_games for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- An active Mines round stores its mine positions; hide it until the round ends.
create policy casino_rounds_select on public.casino_rounds for select to authenticated
  using (
    (user_id = auth.uid() and coalesce(result->>'status', 'done') <> 'active')
    or public.is_admin()
  );

create policy announcements_select on public.announcements for select to authenticated
  using (publish_at <= now() or public.is_admin());
create policy announcements_admin_write on public.announcements for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy audit_logs_admin_select on public.audit_logs for select to authenticated
  using (public.is_admin());

-- ============================================================
-- 0002_rpc_functions.sql
-- ============================================================
-- RPC functions called by the frontend.
-- Every money-moving function runs in one transaction, locks the wallet row with
-- SELECT ... FOR UPDATE, and writes a ledger entry. The caller is always
-- identified by auth.uid(); a p_user_id argument is only accepted when it matches.
-- Prices, rates and fees are always read from the database, never from the client.


-- ============================================================
-- BUY MACHINE
-- ============================================================
create or replace function public.buy_machine(
  p_user_id uuid,
  p_machine_id uuid,
  p_price bigint default null,          -- ignored; kept for client compatibility
  p_rate_bps integer default null,      -- ignored
  p_period_days integer default null,   -- ignored
  p_next_payout_at timestamptz default null  -- ignored
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_machine record;
  v_balance bigint;
  v_new_balance bigint;
  v_owned_count integer;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  if exists (select 1 from profiles where id = p_user_id and frozen) then
    raise exception 'Your account is frozen.';
  end if;

  select * into v_machine from machines where id = p_machine_id;
  if not found or not v_machine.active then
    raise exception 'Machine not available.';
  end if;

  -- Lock the wallet BEFORE counting, so two purchases sent at the same moment
  -- run one after the other and cannot both pass the max-per-user check.
  select balance_cents into v_balance from wallets where user_id = p_user_id for update;

  select count(*) into v_owned_count
    from user_machines
   where user_id = p_user_id and machine_id = p_machine_id and status = 'active';
  if v_owned_count >= v_machine.max_per_user then
    raise exception 'You already own the maximum number of this machine.';
  end if;

  if v_balance < v_machine.price_cents then
    raise exception 'Insufficient balance.';
  end if;

  v_new_balance := v_balance - v_machine.price_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into user_machines (user_id, machine_id, price_paid_cents, rate_bps, period_days, term_cycles, next_payout_at)
  values (p_user_id, p_machine_id, v_machine.price_cents, v_machine.rate_bps, v_machine.period_days,
          v_machine.term_cycles, now() + make_interval(days => v_machine.period_days));

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, -v_machine.price_cents, v_new_balance, 'machine_purchase', 'machines', p_machine_id::text);
end;
$$;


-- ============================================================
-- APPROVE DEPOSIT (admin only)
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

  insert into audit_logs (admin_id, action, target_table, target_id, reason)
  values (v_admin, 'approve_deposit', 'deposits', p_deposit_id::text,
          'Approved deposit of ' || v_deposit.amount_cents || ' cents');
end;
$$;


-- ============================================================
-- REQUEST WITHDRAWAL
-- The fee is computed here from withdrawal_rules; the client value is ignored.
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
  v_payout_account := coalesce(nullif(trim(p_payout_account), ''), v_profile.phone);
  if v_payout_account is null or v_payout_account !~ '^\+[0-9]{8,15}$' then
    raise exception 'Enter a valid phone number to receive the money.';
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'Invalid amount.'; end if;
  if p_amount_cents < v_rules.min_cents then raise exception 'Below minimum withdrawal.'; end if;
  if p_amount_cents > v_rules.max_cents then raise exception 'Above maximum withdrawal.'; end if;

  if not (extract(isodow from now())::smallint = any(v_rules.allowed_weekdays)) then
    raise exception 'Withdrawals are not available today.';
  end if;

  if v_rules.lock_days > 0 and exists (
    select 1 from deposits
     where user_id = p_user_id and status = 'approved'
       and reviewed_at > now() - make_interval(days => v_rules.lock_days)
  ) then
    raise exception 'Funds are locked for % days after a deposit.', v_rules.lock_days;
  end if;

  if v_rules.kyc_threshold_cents > 0 and p_amount_cents >= v_rules.kyc_threshold_cents
     and v_profile.kyc_status <> 'verified' then
    raise exception 'KYC verification required for this amount.';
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

  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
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
-- REVIEW WITHDRAWAL (admin only)
-- requested -> approved | rejected ; approved -> paid | rejected.
-- Rejecting refunds the full amount to the user's wallet.
-- ============================================================
create or replace function public.review_withdrawal(
  p_withdrawal_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid := auth.uid();
  v_w record;
  v_balance bigint;
  v_new_balance bigint;
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  select * into v_w from withdrawals where id = p_withdrawal_id for update;
  if not found then raise exception 'Withdrawal not found.'; end if;

  if not (
    (v_w.status = 'requested' and p_status in ('approved', 'rejected')) or
    (v_w.status = 'approved'  and p_status in ('paid', 'rejected'))
  ) then
    raise exception 'Cannot move a % withdrawal to %.', v_w.status, p_status;
  end if;

  update withdrawals set status = p_status, reviewed_by = v_admin, reviewed_at = now()
   where id = p_withdrawal_id;

  if p_status = 'rejected' then
    select balance_cents into v_balance from wallets where user_id = v_w.user_id for update;
    v_new_balance := v_balance + v_w.amount_cents;
    update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = v_w.user_id;

    insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
    values (v_w.user_id, v_w.amount_cents, v_new_balance, 'withdrawal_refund', 'withdrawals', p_withdrawal_id::text);
  end if;

  insert into audit_logs (admin_id, action, target_table, target_id, reason)
  values (v_admin, 'withdrawal_' || p_status, 'withdrawals', p_withdrawal_id::text,
          'Withdrawal of ' || v_w.amount_cents || ' cents marked ' || p_status);
end;
$$;


-- ============================================================
-- PROVABLY FAIR HELPER
-- First 32 bits of HMAC-SHA256(key = server seed, message), as 0 .. 2^32-1.
-- ============================================================
create or replace function public.fair_uint32(p_server_seed text, p_message text)
returns bigint
language sql
immutable
set search_path = public, extensions
as $$
  select ('x' || lpad(substring(encode(hmac(p_message, p_server_seed, 'sha256'), 'hex') from 1 for 8), 16, '0'))::bit(64)::bigint;
$$;


-- ============================================================
-- PLAY DICE (provably fair)
-- ============================================================
create or replace function public.play_dice(
  p_user_id uuid,
  p_game_id uuid,
  p_stake_cents bigint,
  p_client_seed text,
  p_target integer,
  p_bet_over boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_game record;
  v_profile record;
  v_balance bigint;
  v_new_balance bigint;
  v_server_seed text;
  v_server_seed_hash text;
  v_nonce integer;
  v_roll integer;
  v_won boolean;
  v_win_chance numeric;
  v_multiplier numeric;
  v_payout bigint := 0;
  v_round_id uuid;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  if not exists (select 1 from feature_flags where key = 'casino_enabled' and enabled) then
    raise exception 'Casino is currently disabled.';
  end if;

  select * into v_profile from profiles where id = p_user_id;
  if v_profile.frozen then raise exception 'Account frozen.'; end if;
  if v_profile.casino_self_excluded_until is not null and v_profile.casino_self_excluded_until > now() then
    raise exception 'You are self-excluded until %.', v_profile.casino_self_excluded_until;
  end if;

  select * into v_game from casino_games where id = p_game_id and enabled;
  if not found then raise exception 'Game not available.'; end if;
  if p_stake_cents < v_game.min_bet_cents then raise exception 'Below minimum bet.'; end if;
  if p_stake_cents > v_game.max_bet_cents then raise exception 'Above maximum bet.'; end if;
  if p_target is null or p_target < 2 or p_target > 98 then raise exception 'Target must be between 2 and 98.'; end if;
  if p_client_seed is null or length(p_client_seed) = 0 or length(p_client_seed) > 128 then
    raise exception 'Invalid client seed.';
  end if;

  v_server_seed := encode(gen_random_bytes(32), 'hex');
  v_server_seed_hash := encode(sha256(convert_to(v_server_seed, 'UTF8')), 'hex');

  select coalesce(max(nonce), -1) + 1 into v_nonce
    from casino_rounds where user_id = p_user_id and game_id = p_game_id;

  v_roll := (public.fair_uint32(v_server_seed, p_client_seed || ':' || v_nonce) % 100)::integer + 1;

  if p_bet_over then
    v_won := v_roll > p_target;
    v_win_chance := 100 - p_target;
  else
    v_won := v_roll < p_target;
    v_win_chance := p_target - 1;
  end if;

  v_multiplier := (100.0 / v_win_chance) * ((10000 - v_game.house_edge_bps)::numeric / 10000);
  if v_won then v_payout := floor(p_stake_cents::numeric * v_multiplier); end if;

  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  if v_balance < p_stake_cents then raise exception 'Insufficient balance.'; end if;

  v_new_balance := v_balance - p_stake_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into casino_rounds (user_id, game_id, stake_cents, payout_cents, server_seed_hash, server_seed, client_seed, nonce, result)
  values (p_user_id, p_game_id, p_stake_cents, v_payout, v_server_seed_hash, v_server_seed, p_client_seed, v_nonce,
    jsonb_build_object('game_type', 'dice', 'roll', v_roll, 'target', p_target, 'bet_over', p_bet_over,
                       'won', v_won, 'multiplier', round(v_multiplier, 4)))
  returning id into v_round_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, -p_stake_cents, v_new_balance, 'casino_stake', 'casino_rounds', v_round_id::text);

  if v_payout > 0 then
    v_new_balance := v_new_balance + v_payout;
    update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;
    insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
    values (p_user_id, v_payout, v_new_balance, 'casino_win', 'casino_rounds', v_round_id::text);
  end if;

  return jsonb_build_object('round_id', v_round_id, 'roll', v_roll, 'won', v_won,
                            'payout', v_payout, 'server_seed_hash', v_server_seed_hash);
end;
$$;


-- ============================================================
-- CLAIM VIDEO REWARD (once per video)
-- ============================================================
create or replace function public.claim_video_reward(
  p_user_id uuid,
  p_video_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_video record;
  v_balance bigint;
  v_new_balance bigint;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select * into v_video from videos where id = p_video_id and active;
  if not found then raise exception 'Video not available.'; end if;

  -- Lock the wallet first: a second claim sent at the same moment waits here,
  -- then sees rewarded = true below and is refused instead of paying twice.
  select balance_cents into v_balance from wallets where user_id = p_user_id for update;

  if exists (select 1 from video_views where user_id = p_user_id and video_id = p_video_id and rewarded) then
    raise exception 'Already claimed.';
  end if;

  insert into video_views (user_id, video_id, completed_at, rewarded)
  values (p_user_id, p_video_id, now(), true)
  on conflict (user_id, video_id) do update set completed_at = now(), rewarded = true;

  v_new_balance := v_balance + v_video.reward_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, v_video.reward_cents, v_new_balance, 'video_reward', 'videos', p_video_id::text);
end;
$$;


-- ============================================================
-- COMPLETE TASK (once per task)
-- ============================================================
create or replace function public.complete_task(
  p_user_id uuid,
  p_task_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task record;
  v_balance bigint;
  v_new_balance bigint;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select * into v_task from tasks where id = p_task_id and active;
  if not found then raise exception 'Task not available.'; end if;

  -- Same ordering as claim_video_reward: lock first, then check.
  select balance_cents into v_balance from wallets where user_id = p_user_id for update;

  if exists (select 1 from task_completions where user_id = p_user_id and task_id = p_task_id) then
    raise exception 'Already completed.';
  end if;

  insert into task_completions (user_id, task_id) values (p_user_id, p_task_id);

  v_new_balance := v_balance + v_task.reward_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, v_task.reward_cents, v_new_balance, 'task_reward', 'tasks', p_task_id::text);
end;
$$;


-- ============================================================
-- ADMIN ADJUST BALANCE (admin only, reason required)
-- ============================================================
create or replace function public.admin_adjust_balance(
  p_user_id uuid,
  p_amount_cents bigint,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid := auth.uid();
  v_balance bigint;
  v_new_balance bigint;
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;
  if p_reason is null or trim(p_reason) = '' then raise exception 'Reason is required.'; end if;
  if p_amount_cents is null or p_amount_cents = 0 then raise exception 'Amount must not be zero.'; end if;

  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  if not found then raise exception 'User not found.'; end if;

  v_new_balance := v_balance + p_amount_cents;
  if v_new_balance < 0 then raise exception 'Resulting balance would be negative.'; end if;

  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, p_amount_cents, v_new_balance, 'admin_adjustment', 'profiles', p_user_id::text);

  insert into audit_logs (admin_id, action, target_table, target_id, reason, before_data, after_data)
  values (v_admin, 'adjust_balance', 'wallets', p_user_id::text, p_reason,
          jsonb_build_object('balance_cents', v_balance),
          jsonb_build_object('balance_cents', v_new_balance));
end;
$$;


-- ============================================================
-- PREVIEW PAYOUTS (admin only, read-only)
-- amount_cents = this cycle's return + principal_cents (capital, final cycle only).
-- ============================================================
create or replace function public.preview_payouts(p_date date)
returns table (
  user_id uuid,
  email text,
  machine_name text,
  machine_id uuid,
  user_machine_id uuid,
  amount_cents bigint,
  principal_cents bigint,
  cycle_no integer,
  term_cycles integer
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  return query
    select
      um.user_id,
      coalesce(p.phone, p.email),
      m.name,
      um.machine_id,
      um.id,
      floor(um.price_paid_cents::numeric * um.rate_bps / 10000)::bigint
        + case when um.cycles_paid + 1 >= um.term_cycles then um.price_paid_cents else 0 end,
      case when um.cycles_paid + 1 >= um.term_cycles then um.price_paid_cents else 0 end,
      um.cycles_paid + 1,
      um.term_cycles
    from user_machines um
    join profiles p on p.id = um.user_id
    join machines m on m.id = um.machine_id
    where um.status = 'active'
      and um.next_payout_at::date <= p_date
      and not exists (
        select 1 from payouts po where po.user_machine_id = um.id and po.payout_date = p_date
      );
end;
$$;


-- ============================================================
-- CONFIRM PAYOUTS (admin only)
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
-- Permissions: signed-in users only (never anonymous visitors).
-- ============================================================
revoke execute on function public.buy_machine(uuid, uuid, bigint, integer, integer, timestamptz) from public, anon;
revoke execute on function public.approve_deposit(uuid, uuid) from public, anon;
revoke execute on function public.request_withdrawal(uuid, bigint, bigint, text, text, text) from public, anon;
revoke execute on function public.review_withdrawal(uuid, text) from public, anon;
revoke execute on function public.play_dice(uuid, uuid, bigint, text, integer, boolean) from public, anon;
revoke execute on function public.claim_video_reward(uuid, uuid) from public, anon;
revoke execute on function public.complete_task(uuid, uuid) from public, anon;
revoke execute on function public.admin_adjust_balance(uuid, bigint, text) from public, anon;
revoke execute on function public.preview_payouts(date) from public, anon;
revoke execute on function public.confirm_payouts(date, uuid) from public, anon;

grant execute on function public.buy_machine(uuid, uuid, bigint, integer, integer, timestamptz) to authenticated;
grant execute on function public.approve_deposit(uuid, uuid) to authenticated;
grant execute on function public.request_withdrawal(uuid, bigint, bigint, text, text, text) to authenticated;
grant execute on function public.review_withdrawal(uuid, text) to authenticated;
grant execute on function public.play_dice(uuid, uuid, bigint, text, integer, boolean) to authenticated;
grant execute on function public.claim_video_reward(uuid, uuid) to authenticated;
grant execute on function public.complete_task(uuid, uuid) to authenticated;
grant execute on function public.admin_adjust_balance(uuid, bigint, text) to authenticated;
grant execute on function public.preview_payouts(date) to authenticated;
grant execute on function public.confirm_payouts(date, uuid) to authenticated;

-- ============================================================
-- 0003_casino_extra_games.sql
-- ============================================================
-- Coin Flip, Mines (start / reveal / cashout / resume) and Roulette.
-- Same guarantees as play_dice: caller must be auth.uid(), provably fair
-- outcomes via fair_uint32(), wallet row locking and ledger entries.


-- Shared pre-flight checks for every casino bet.
create or replace function public.casino_preflight(
  p_user_id uuid,
  p_game_id uuid,
  p_stake_cents bigint,
  p_client_seed text
)
returns casino_games
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game casino_games;
  v_profile record;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  if not exists (select 1 from feature_flags where key = 'casino_enabled' and enabled) then
    raise exception 'Casino is currently disabled.';
  end if;

  select * into v_profile from profiles where id = p_user_id;
  if v_profile.frozen then raise exception 'Account frozen.'; end if;
  if v_profile.casino_self_excluded_until is not null and v_profile.casino_self_excluded_until > now() then
    raise exception 'You are self-excluded until %.', v_profile.casino_self_excluded_until;
  end if;

  select * into v_game from casino_games where id = p_game_id and enabled;
  if not found then raise exception 'Game not available.'; end if;
  if p_stake_cents is null or p_stake_cents < v_game.min_bet_cents then raise exception 'Below minimum bet.'; end if;
  if p_stake_cents > v_game.max_bet_cents then raise exception 'Above maximum bet.'; end if;
  if p_client_seed is null or length(p_client_seed) = 0 or length(p_client_seed) > 128 then
    raise exception 'Invalid client seed.';
  end if;

  return v_game;
end;
$$;


-- Debits the stake and records the round; returns (round_id, balance after stake).
create or replace function public.casino_open_round(
  p_user_id uuid,
  p_game_id uuid,
  p_stake_cents bigint,
  p_server_seed text,
  p_client_seed text,
  p_nonce integer,
  p_payout_cents bigint,
  p_result jsonb,
  out round_id uuid,
  out balance_after bigint
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_balance bigint;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  if v_balance < p_stake_cents then raise exception 'Insufficient balance.'; end if;

  balance_after := v_balance - p_stake_cents;
  update wallets set balance_cents = balance_after, updated_at = now() where user_id = p_user_id;

  insert into casino_rounds (user_id, game_id, stake_cents, payout_cents, server_seed_hash, server_seed, client_seed, nonce, result)
  values (p_user_id, p_game_id, p_stake_cents, p_payout_cents,
          encode(sha256(convert_to(p_server_seed, 'UTF8')), 'hex'),
          p_server_seed, p_client_seed, p_nonce, p_result)
  returning id into round_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, -p_stake_cents, balance_after, 'casino_stake', 'casino_rounds', round_id::text);
end;
$$;


-- Credits a win to the wallet with a ledger entry; returns the new balance.
create or replace function public.casino_pay_win(
  p_user_id uuid,
  p_round_id uuid,
  p_amount_cents bigint
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_balance bigint;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  update wallets set balance_cents = balance_cents + p_amount_cents, updated_at = now()
   where user_id = p_user_id
  returning balance_cents into v_new_balance;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, p_amount_cents, v_new_balance, 'casino_win', 'casino_rounds', p_round_id::text);

  return v_new_balance;
end;
$$;


-- ============================================================
-- PLAY COINFLIP
-- ============================================================
create or replace function public.play_coinflip(
  p_user_id uuid,
  p_game_id uuid,
  p_stake_cents bigint,
  p_client_seed text,
  p_choice text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_game casino_games;
  v_server_seed text := encode(gen_random_bytes(32), 'hex');
  v_nonce integer;
  v_side text;
  v_won boolean;
  v_multiplier numeric;
  v_payout bigint := 0;
  v_round record;
begin
  v_game := public.casino_preflight(p_user_id, p_game_id, p_stake_cents, p_client_seed);
  if p_choice not in ('heads', 'tails') then raise exception 'Invalid choice.'; end if;

  select coalesce(max(nonce), -1) + 1 into v_nonce
    from casino_rounds where user_id = p_user_id and game_id = p_game_id;

  v_side := case when public.fair_uint32(v_server_seed, p_client_seed || ':' || v_nonce) % 2 = 0
                 then 'heads' else 'tails' end;
  v_won := v_side = p_choice;
  v_multiplier := 2 * ((10000 - v_game.house_edge_bps)::numeric / 10000);
  if v_won then v_payout := floor(p_stake_cents::numeric * v_multiplier); end if;

  select * into v_round from public.casino_open_round(
    p_user_id, p_game_id, p_stake_cents, v_server_seed, p_client_seed, v_nonce, v_payout,
    jsonb_build_object('game_type', 'coinflip', 'side', v_side, 'choice', p_choice,
                       'won', v_won, 'multiplier', round(v_multiplier, 4)));

  if v_payout > 0 then perform public.casino_pay_win(p_user_id, v_round.round_id, v_payout); end if;

  return jsonb_build_object('round_id', v_round.round_id, 'side', v_side, 'won', v_won, 'payout', v_payout);
end;
$$;


-- ============================================================
-- START MINES
-- Mines are placed with a provably fair Fisher-Yates shuffle of tiles 0..24.
-- ============================================================
create or replace function public.start_mines(
  p_user_id uuid,
  p_game_id uuid,
  p_stake_cents bigint,
  p_client_seed text,
  p_mine_count integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_game casino_games;
  v_server_seed text := encode(gen_random_bytes(32), 'hex');
  v_nonce integer;
  v_tiles integer[] := array(select generate_series(0, 24));
  v_i integer;
  v_j integer;
  v_tmp integer;
  v_round record;
begin
  v_game := public.casino_preflight(p_user_id, p_game_id, p_stake_cents, p_client_seed);
  if p_mine_count is null or p_mine_count < 1 or p_mine_count > 24 then
    raise exception 'Mine count must be 1-24.';
  end if;

  if exists (
    select 1 from casino_rounds
     where user_id = p_user_id and result->>'game_type' = 'mines' and result->>'status' = 'active'
  ) then
    raise exception 'Finish your current Mines game first.';
  end if;

  select coalesce(max(nonce), -1) + 1 into v_nonce
    from casino_rounds where user_id = p_user_id and game_id = p_game_id;

  for v_i in 1..p_mine_count loop
    v_j := v_i + (public.fair_uint32(v_server_seed, p_client_seed || ':' || v_nonce || ':' || v_i) % (26 - v_i))::integer;
    v_tmp := v_tiles[v_i];
    v_tiles[v_i] := v_tiles[v_j];
    v_tiles[v_j] := v_tmp;
  end loop;

  select * into v_round from public.casino_open_round(
    p_user_id, p_game_id, p_stake_cents, v_server_seed, p_client_seed, v_nonce, 0,
    jsonb_build_object(
      'game_type', 'mines',
      'mine_count', p_mine_count,
      'mine_positions', to_jsonb(v_tiles[1:p_mine_count]),
      'revealed', '[]'::jsonb,
      'status', 'active',
      'house_edge_bps', v_game.house_edge_bps
    ));

  return jsonb_build_object('round_id', v_round.round_id);
end;
$$;


-- Multiplier after p_revealed safe picks with p_mines mines on 25 tiles.
create or replace function public.mines_multiplier(p_mines integer, p_revealed integer, p_house_edge_bps integer)
returns numeric
language plpgsql
immutable
as $$
declare
  v_prob numeric := 1;
  v_i integer;
begin
  for v_i in 0..(p_revealed - 1) loop
    v_prob := v_prob * (25 - p_mines - v_i)::numeric / (25 - v_i)::numeric;
  end loop;
  return (1 / v_prob) * ((10000 - p_house_edge_bps)::numeric / 10000);
end;
$$;


-- Locks and returns the caller's active Mines round, or raises.
create or replace function public.mines_lock_active(p_user_id uuid, p_round_id uuid)
returns casino_rounds
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round casino_rounds;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select * into v_round from casino_rounds
   where id = p_round_id and user_id = p_user_id
   for update;
  if not found then raise exception 'Round not found.'; end if;
  if v_round.result->>'game_type' is distinct from 'mines'
     or v_round.result->>'status' is distinct from 'active' then
    raise exception 'Game already ended.';
  end if;
  return v_round;
end;
$$;


-- ============================================================
-- REVEAL MINE TILE
-- ============================================================
create or replace function public.reveal_mine_tile(
  p_user_id uuid,
  p_round_id uuid,
  p_tile_index integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round casino_rounds;
begin
  v_round := public.mines_lock_active(p_user_id, p_round_id);
  if p_tile_index is null or p_tile_index < 0 or p_tile_index > 24 then raise exception 'Invalid tile.'; end if;
  if v_round.result->'revealed' @> to_jsonb(p_tile_index) then raise exception 'Tile already revealed.'; end if;

  if v_round.result->'mine_positions' @> to_jsonb(p_tile_index) then
    update casino_rounds
       set result = result || jsonb_build_object('status', 'lost', 'hit', p_tile_index)
     where id = p_round_id;
    return jsonb_build_object('is_mine', true, 'mine_positions', v_round.result->'mine_positions');
  end if;

  update casino_rounds
     set result = jsonb_set(result, '{revealed}', (result->'revealed') || to_jsonb(p_tile_index))
   where id = p_round_id;
  return jsonb_build_object('is_mine', false);
end;
$$;


-- ============================================================
-- CASHOUT MINES
-- ============================================================
create or replace function public.cashout_mines(
  p_user_id uuid,
  p_round_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round casino_rounds;
  v_revealed integer;
  v_multiplier numeric;
  v_payout bigint;
  v_new_balance bigint;
begin
  v_round := public.mines_lock_active(p_user_id, p_round_id);

  v_revealed := jsonb_array_length(v_round.result->'revealed');
  if v_revealed = 0 then raise exception 'Reveal at least one tile first.'; end if;

  v_multiplier := public.mines_multiplier(
    (v_round.result->>'mine_count')::integer, v_revealed, (v_round.result->>'house_edge_bps')::integer);
  v_payout := floor(v_round.stake_cents::numeric * v_multiplier);

  update casino_rounds
     set payout_cents = v_payout,
         result = result || jsonb_build_object('status', 'won', 'multiplier', round(v_multiplier, 4))
   where id = p_round_id;

  v_new_balance := public.casino_pay_win(p_user_id, p_round_id, v_payout);

  return jsonb_build_object(
    'payout', v_payout,
    'multiplier', round(v_multiplier, 4),
    'new_balance', v_new_balance,
    'mine_positions', v_round.result->'mine_positions'
  );
end;
$$;


-- ============================================================
-- ACTIVE MINES ROUND (resume after a page refresh; never exposes mines)
-- ============================================================
create or replace function public.get_active_mines_round(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round casino_rounds;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select * into v_round from casino_rounds
   where user_id = p_user_id and result->>'game_type' = 'mines' and result->>'status' = 'active'
   order by created_at desc
   limit 1;
  if not found then return null; end if;

  return jsonb_build_object(
    'round_id', v_round.id,
    'stake_cents', v_round.stake_cents,
    'mine_count', (v_round.result->>'mine_count')::integer,
    'revealed', v_round.result->'revealed'
  );
end;
$$;


-- ============================================================
-- PLAY ROULETTE (single-zero European wheel, 0-36)
-- ============================================================
create or replace function public.play_roulette(
  p_user_id uuid,
  p_game_id uuid,
  p_stake_cents bigint,
  p_client_seed text,
  p_bet_type text,
  p_bet_value integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_game casino_games;
  v_server_seed text := encode(gen_random_bytes(32), 'hex');
  v_nonce integer;
  v_number integer;
  v_color text;
  v_won boolean;
  v_multiplier integer;
  v_payout bigint := 0;
  v_round record;
  v_red integer[] := array[1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];
begin
  v_game := public.casino_preflight(p_user_id, p_game_id, p_stake_cents, p_client_seed);
  if p_bet_type not in ('red', 'black', 'green', 'odd', 'even', '1-18', '19-36', 'number') then
    raise exception 'Invalid bet type.';
  end if;
  if p_bet_type = 'number' and (p_bet_value is null or p_bet_value < 0 or p_bet_value > 36) then
    raise exception 'Pick a number from 0 to 36.';
  end if;

  select coalesce(max(nonce), -1) + 1 into v_nonce
    from casino_rounds where user_id = p_user_id and game_id = p_game_id;

  v_number := (public.fair_uint32(v_server_seed, p_client_seed || ':' || v_nonce) % 37)::integer;
  v_color := case when v_number = 0 then 'green'
                  when v_number = any(v_red) then 'red'
                  else 'black' end;

  case p_bet_type
    when 'red'    then v_won := v_color = 'red';   v_multiplier := 2;
    when 'black'  then v_won := v_color = 'black'; v_multiplier := 2;
    when 'green'  then v_won := v_number = 0;      v_multiplier := 36;
    when 'odd'    then v_won := v_number > 0 and v_number % 2 = 1; v_multiplier := 2;
    when 'even'   then v_won := v_number > 0 and v_number % 2 = 0; v_multiplier := 2;
    when '1-18'   then v_won := v_number between 1 and 18;  v_multiplier := 2;
    when '19-36'  then v_won := v_number between 19 and 36; v_multiplier := 2;
    when 'number' then v_won := v_number = p_bet_value;     v_multiplier := 36;
  end case;

  if v_won then v_payout := p_stake_cents * v_multiplier; end if;

  select * into v_round from public.casino_open_round(
    p_user_id, p_game_id, p_stake_cents, v_server_seed, p_client_seed, v_nonce, v_payout,
    jsonb_build_object('game_type', 'roulette', 'number', v_number, 'color', v_color,
                       'bet_type', p_bet_type, 'bet_value', p_bet_value,
                       'won', v_won, 'multiplier', v_multiplier));

  if v_payout > 0 then perform public.casino_pay_win(p_user_id, v_round.round_id, v_payout); end if;

  return jsonb_build_object('round_id', v_round.round_id, 'number', v_number, 'color', v_color,
                            'won', v_won, 'payout', v_payout);
end;
$$;


-- ============================================================
-- Permissions. Internal helpers are not callable from the API at all.
-- ============================================================
revoke execute on function public.casino_preflight(uuid, uuid, bigint, text) from public, anon, authenticated;
revoke execute on function public.casino_open_round(uuid, uuid, bigint, text, text, integer, bigint, jsonb) from public, anon, authenticated;
revoke execute on function public.casino_pay_win(uuid, uuid, bigint) from public, anon, authenticated;
revoke execute on function public.mines_lock_active(uuid, uuid) from public, anon, authenticated;

revoke execute on function public.play_coinflip(uuid, uuid, bigint, text, text) from public, anon;
revoke execute on function public.start_mines(uuid, uuid, bigint, text, integer) from public, anon;
revoke execute on function public.reveal_mine_tile(uuid, uuid, integer) from public, anon;
revoke execute on function public.cashout_mines(uuid, uuid) from public, anon;
revoke execute on function public.get_active_mines_round(uuid) from public, anon;
revoke execute on function public.play_roulette(uuid, uuid, bigint, text, text, integer) from public, anon;

grant execute on function public.play_coinflip(uuid, uuid, bigint, text, text) to authenticated;
grant execute on function public.start_mines(uuid, uuid, bigint, text, integer) to authenticated;
grant execute on function public.reveal_mine_tile(uuid, uuid, integer) to authenticated;
grant execute on function public.cashout_mines(uuid, uuid) to authenticated;
grant execute on function public.get_active_mines_round(uuid) to authenticated;
grant execute on function public.play_roulette(uuid, uuid, bigint, text, text, integer) to authenticated;

-- ============================================================
-- 0004_sms_payments.sql
-- ============================================================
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

-- ============================================================
-- 0005_responsible_gambling.sql
-- ============================================================
-- Responsible gambling: daily casino loss limit and self-exclusion.
--
-- Reuses two columns that already exist on profiles (0001):
--   casino_daily_loss_limit_cents  limit in force (null = no limit)
--   casino_self_excluded_until     end of self-exclusion
-- and adds the pending-increase pair.
--
-- Rules:
--   * Net loss = casino stakes minus casino wins over the rolling last 24 hours,
--     read from ledger_entries (casino_rounds.payout_cents stays 0 while a Mines
--     round is open, the ledger does not). Never below 0.
--   * A bet is refused when net loss + stake would exceed the limit in force.
--   * Lowering the limit (or setting one where there was none) applies at once.
--   * Raising the limit (or removing it) is stored as pending and applies 24 hours
--     later. Setting the limit back to its current value cancels the pending change.
--   * Self-exclusion of 7, 30 or 90 days blocks all casino play. It can be extended
--     but never shortened.


alter table public.profiles
  add column if not exists casino_loss_limit_pending_cents bigint
    check (casino_loss_limit_pending_cents is null or casino_loss_limit_pending_cents > 0),
  -- Not null = a pending change exists. With pending_cents null it means "remove the limit".
  add column if not exists casino_loss_limit_effective_at timestamptz;


-- ============================================================
-- NET CASINO LOSS, ROLLING 24 HOURS (internal)
-- ============================================================
create or replace function public.casino_net_loss_cents(p_user_id uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select greatest(0, coalesce(-sum(amount_cents), 0))::bigint
    from public.ledger_entries
   where user_id = p_user_id
     and entry_type in ('casino_stake', 'casino_win')
     and created_at > now() - interval '24 hours';
$$;


-- ============================================================
-- LOSS LIMIT IN FORCE NOW (internal)
-- A pending change whose 24 hours have passed counts as applied.
-- ============================================================
create or replace function public.casino_loss_limit_in_force(p_profile public.profiles)
returns bigint
language sql
stable
set search_path = public
as $$
  select case
    when p_profile.casino_loss_limit_effective_at is not null
         and p_profile.casino_loss_limit_effective_at <= now()
      then p_profile.casino_loss_limit_pending_cents
    else p_profile.casino_daily_loss_limit_cents
  end;
$$;


-- ============================================================
-- CASINO PREFLIGHT (same signature as 0003; adds the loss-limit check)
-- ============================================================
create or replace function public.casino_preflight(
  p_user_id uuid,
  p_game_id uuid,
  p_stake_cents bigint,
  p_client_seed text
)
returns casino_games
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game casino_games;
  v_profile public.profiles;
  v_limit bigint;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  if not exists (select 1 from feature_flags where key = 'casino_enabled' and enabled) then
    raise exception 'Casino is currently disabled.';
  end if;

  -- Row lock: two bets from the same user are checked one after the other,
  -- so they cannot both slip under the limit.
  select * into v_profile from profiles where id = p_user_id for update;
  if not found then raise exception 'Profile not found.'; end if;
  if v_profile.frozen then raise exception 'Account frozen.'; end if;
  if v_profile.casino_self_excluded_until is not null and v_profile.casino_self_excluded_until > now() then
    raise exception 'You are self-excluded until %.', v_profile.casino_self_excluded_until;
  end if;

  select * into v_game from casino_games where id = p_game_id and enabled;
  if not found then raise exception 'Game not available.'; end if;
  if p_stake_cents is null or p_stake_cents < v_game.min_bet_cents then raise exception 'Below minimum bet.'; end if;
  if p_stake_cents > v_game.max_bet_cents then raise exception 'Above maximum bet.'; end if;
  if p_client_seed is null or length(p_client_seed) = 0 or length(p_client_seed) > 128 then
    raise exception 'Invalid client seed.';
  end if;

  v_limit := public.casino_loss_limit_in_force(v_profile);
  if v_limit is not null and public.casino_net_loss_cents(p_user_id) + p_stake_cents > v_limit then
    raise exception 'This bet would exceed your daily loss limit.';
  end if;

  return v_game;
end;
$$;


-- ============================================================
-- PLAY DICE (same signature as 0002; now uses the shared casino_preflight)
-- ============================================================
create or replace function public.play_dice(
  p_user_id uuid,
  p_game_id uuid,
  p_stake_cents bigint,
  p_client_seed text,
  p_target integer,
  p_bet_over boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_game casino_games;
  v_balance bigint;
  v_new_balance bigint;
  v_server_seed text;
  v_server_seed_hash text;
  v_nonce integer;
  v_roll integer;
  v_won boolean;
  v_win_chance numeric;
  v_multiplier numeric;
  v_payout bigint := 0;
  v_round_id uuid;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  -- Casino flag, frozen account, self-exclusion, daily loss limit, bet range, client seed.
  v_game := public.casino_preflight(p_user_id, p_game_id, p_stake_cents, p_client_seed);
  if p_target is null or p_target < 2 or p_target > 98 then raise exception 'Target must be between 2 and 98.'; end if;

  v_server_seed := encode(gen_random_bytes(32), 'hex');
  v_server_seed_hash := encode(sha256(convert_to(v_server_seed, 'UTF8')), 'hex');

  select coalesce(max(nonce), -1) + 1 into v_nonce
    from casino_rounds where user_id = p_user_id and game_id = p_game_id;

  v_roll := (public.fair_uint32(v_server_seed, p_client_seed || ':' || v_nonce) % 100)::integer + 1;

  if p_bet_over then
    v_won := v_roll > p_target;
    v_win_chance := 100 - p_target;
  else
    v_won := v_roll < p_target;
    v_win_chance := p_target - 1;
  end if;

  v_multiplier := (100.0 / v_win_chance) * ((10000 - v_game.house_edge_bps)::numeric / 10000);
  if v_won then v_payout := floor(p_stake_cents::numeric * v_multiplier); end if;

  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  if v_balance < p_stake_cents then raise exception 'Insufficient balance.'; end if;

  v_new_balance := v_balance - p_stake_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into casino_rounds (user_id, game_id, stake_cents, payout_cents, server_seed_hash, server_seed, client_seed, nonce, result)
  values (p_user_id, p_game_id, p_stake_cents, v_payout, v_server_seed_hash, v_server_seed, p_client_seed, v_nonce,
    jsonb_build_object('game_type', 'dice', 'roll', v_roll, 'target', p_target, 'bet_over', p_bet_over,
                       'won', v_won, 'multiplier', round(v_multiplier, 4)))
  returning id into v_round_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, -p_stake_cents, v_new_balance, 'casino_stake', 'casino_rounds', v_round_id::text);

  if v_payout > 0 then
    v_new_balance := v_new_balance + v_payout;
    update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;
    insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
    values (p_user_id, v_payout, v_new_balance, 'casino_win', 'casino_rounds', v_round_id::text);
  end if;

  return jsonb_build_object('round_id', v_round_id, 'roll', v_roll, 'won', v_won,
                            'payout', v_payout, 'server_seed_hash', v_server_seed_hash);
end;
$$;


-- ============================================================
-- GET CASINO LIMITS
-- pending_effective_at not null with pending_limit_cents null = limit removal pending.
-- ============================================================
create or replace function public.get_casino_limits(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_pending_open boolean;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select * into v_profile from profiles where id = p_user_id;
  if not found then raise exception 'Profile not found.'; end if;

  v_pending_open := v_profile.casino_loss_limit_effective_at is not null
                    and v_profile.casino_loss_limit_effective_at > now();

  return jsonb_build_object(
    'daily_loss_limit_cents', public.casino_loss_limit_in_force(v_profile),
    'pending_limit_cents', case when v_pending_open then v_profile.casino_loss_limit_pending_cents end,
    'pending_effective_at', case when v_pending_open then v_profile.casino_loss_limit_effective_at end,
    'self_excluded_until', case when v_profile.casino_self_excluded_until > now()
                                then v_profile.casino_self_excluded_until end,
    'net_loss_24h_cents', public.casino_net_loss_cents(p_user_id)
  );
end;
$$;


-- ============================================================
-- SET CASINO LIMITS
-- p_daily_loss_limit_cents: null = leave unchanged, 0 = remove the limit,
--   otherwise 1 000 to 10 000 000 FCFA (100 000 to 1 000 000 000 cents).
-- p_exclude_days: 0 = no change, or 7, 30, 90.
-- ============================================================
create or replace function public.set_casino_limits(
  p_user_id uuid,
  p_daily_loss_limit_cents bigint,
  p_exclude_days integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_current bigint;
  v_pending bigint;
  v_pending_at timestamptz;
  v_new bigint;
  v_until timestamptz;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  if p_daily_loss_limit_cents is not null and p_daily_loss_limit_cents <> 0
     and (p_daily_loss_limit_cents < 100000 or p_daily_loss_limit_cents > 1000000000) then
    raise exception 'Daily loss limit must be between 1 000 and 10 000 000 FCFA.';
  end if;
  if p_exclude_days is null or p_exclude_days not in (0, 7, 30, 90) then
    raise exception 'Self-exclusion must be 7, 30 or 90 days.';
  end if;

  select * into v_profile from profiles where id = p_user_id for update;
  if not found then raise exception 'Profile not found.'; end if;

  -- First apply a pending change whose 24 hours have passed.
  v_current := v_profile.casino_daily_loss_limit_cents;
  v_pending := v_profile.casino_loss_limit_pending_cents;
  v_pending_at := v_profile.casino_loss_limit_effective_at;
  if v_pending_at is not null and v_pending_at <= now() then
    v_current := v_pending;
    v_pending := null;
    v_pending_at := null;
  end if;

  if p_daily_loss_limit_cents is not null then
    v_new := nullif(p_daily_loss_limit_cents, 0);  -- null = no limit

    if v_new is not distinct from v_current then
      -- Same as the limit in force: cancel any pending increase.
      v_pending := null;
      v_pending_at := null;
    elsif v_new is not null and (v_current is null or v_new < v_current) then
      -- Stricter: applies immediately and replaces any pending increase.
      v_current := v_new;
      v_pending := null;
      v_pending_at := null;
    else
      -- Looser (higher limit or no limit): cooling-off of 24 hours.
      v_pending := v_new;
      v_pending_at := now() + interval '24 hours';
    end if;
  end if;

  -- Self-exclusion can only be extended, never shortened.
  v_until := v_profile.casino_self_excluded_until;
  if p_exclude_days > 0 then
    v_until := greatest(coalesce(v_until, now()), now() + make_interval(days => p_exclude_days));
  end if;

  update profiles
     set casino_daily_loss_limit_cents = v_current,
         casino_loss_limit_pending_cents = v_pending,
         casino_loss_limit_effective_at = v_pending_at,
         casino_self_excluded_until = v_until
   where id = p_user_id;

  return public.get_casino_limits(p_user_id);
end;
$$;


-- ============================================================
-- Permissions. Internal helpers are not callable from the API at all.
-- casino_preflight and play_dice keep the grants from 0002/0003
-- (create or replace preserves them).
-- ============================================================
revoke execute on function public.casino_net_loss_cents(uuid) from public, anon, authenticated;
revoke execute on function public.casino_loss_limit_in_force(public.profiles) from public, anon, authenticated;

revoke execute on function public.get_casino_limits(uuid) from public, anon;
revoke execute on function public.set_casino_limits(uuid, bigint, integer) from public, anon;

grant execute on function public.get_casino_limits(uuid) to authenticated;
grant execute on function public.set_casino_limits(uuid, bigint, integer) to authenticated;

-- ============================================================
-- 0006_ussd_quick_pay.sql
-- ============================================================
-- One-tap "quick pay" USSD codes for Mobile Money deposits.
--
-- There is no payment company in the loop. The customer sends Mobile Money to
-- the owner's merchant number themselves; the owner's phone forwards the
-- operator's payment SMS to /api/sms and the server credits the account (0004).
--
-- To save the customer dialling, each payment method may carry the operator's
-- own "send money" USSD code as a template, for example a code ending in
-- *{number}*{amount}#. The deposit page swaps in the merchant number (national
-- digits) and the amount in whole francs, and offers the result as a tel: link.
--
-- Nothing is seeded. We do not know each operator's exact transfer code, and a
-- wrong code would open the wrong menu or send money somewhere else. The owner
-- enters and tests the real code in Admin > Settings.
--
-- Access check: payment_methods_select (0001) lets every signed-in user read the
-- row, and payment_methods_admin_update (0001) is a row-level policy
--   for update to authenticated using (is_admin()) with check (is_admin())
-- with no column list. Table-level privileges cover columns added later, and no
-- migration grants column-level privileges on this table, so admins can already
-- update the new column and nobody else can. No policy or grant change needed.


-- ============================================================
-- payment_methods.ussd_template
-- NULL = no quick-pay code (the deposit page shows plain steps instead).
-- Otherwise 1-80 characters made only of digits, '*', '#', and the
-- placeholders {number} and {amount}. The admin page applies the same rule.
-- ============================================================
alter table public.payment_methods
  add column if not exists ussd_template text;

alter table public.payment_methods
  drop constraint if exists payment_methods_ussd_template_check;

alter table public.payment_methods
  add constraint payment_methods_ussd_template_check check (
    ussd_template is null
    or (
      char_length(ussd_template) between 1 and 80
      and ussd_template ~ '^([0-9*#]|\{number\}|\{amount\})+$'
    )
  );

comment on column public.payment_methods.ussd_template is
  'Operator USSD transfer code with {number} and {amount} placeholders, entered and tested by the owner. NULL = none.';


-- ============================================================
-- Retire user-created deposit requests.
-- Deposits are now credited from the operator's SMS (0004). A pending request
-- for the same money, approved later by an admin, would credit that payment a
-- second time, so users can no longer create requests. Existing rows and the
-- admin deposits page stay as they are. sms_credit_payment() and
-- approve_deposit() are security definer and are not affected by this policy.
-- ============================================================
drop policy if exists deposits_insert_pending on public.deposits;


-- ============================================================
-- The default instructions from 0001 tell users to put a "reference code" in
-- the transfer note. That reference no longer exists, so clear the text where
-- the owner has not changed it. Edited instructions are left alone.
-- ============================================================
update public.payment_methods
   set instructions = ''
 where (code = 'mtn_momo'
        and instructions = 'Send the exact amount to the MoMo number below and put your reference code in the transfer note.')
    or (code = 'orange_money'
        and instructions = 'Send the exact amount to the Orange Money number below and put your reference code in the transfer note.')
    or (code = 'bank_transfer'
        and instructions = 'Make a bank transfer to the account below and use your reference code as the payment reference.');

-- ============================================================
-- 0007_machine_categories.sql
-- ============================================================
-- Wider machine scope and machine deletion.
--
-- 1. machines.category: besides the four renewable-energy types (solar, wind,
--    hydro, biogas) a machine can now be 'mining' (Bitcoin mining: the stake
--    pays for mining machines, their electricity and upkeep), 'agriculture' or
--    'real_estate'. The category is only a label; each machine's description,
--    written by the admin, says what the money actually funds.
-- 2. admin_delete_machine: lets an admin delete a machine nobody has bought.
--    A machine with investors (any user_machines row, whatever its status) is
--    kept, because purchases, payouts and the ledger point to it; deactivate it
--    instead.


-- ============================================================
-- CATEGORY CHECK CONSTRAINT
-- 0001 declared the check inline, so Postgres named it automatically
-- (normally machines_category_check). Look it up rather than trusting the
-- name: drop every check constraint on public.machines that covers the
-- category column, then add one with a fixed name. Safe to run twice.
-- ============================================================
do $$
declare
  v_name text;
begin
  for v_name in
    select con.conname
      from pg_constraint con
     where con.conrelid = 'public.machines'::regclass
       and con.contype = 'c'
       and exists (
         select 1
           from pg_attribute att
          where att.attrelid = con.conrelid
            and att.attnum = any (con.conkey)
            and att.attname = 'category'
       )
  loop
    execute format('alter table public.machines drop constraint %I', v_name);
  end loop;
end $$;

alter table public.machines
  add constraint machines_category_check
  check (category in ('solar', 'wind', 'hydro', 'biogas', 'mining', 'agriculture', 'real_estate'));


-- ============================================================
-- ADMIN DELETE MACHINE (admin only)
-- The FOR UPDATE lock orders this against a concurrent buy_machine: the
-- purchase's foreign-key check waits for the lock, so a machine can never be
-- deleted between the investor check and the delete.
-- ============================================================
create or replace function public.admin_delete_machine(p_machine_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid := auth.uid();
  v_machine machines;
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  select * into v_machine from machines where id = p_machine_id for update;
  if not found then raise exception 'Machine not found.'; end if;

  if exists (select 1 from user_machines where machine_id = p_machine_id) then
    raise exception 'This machine has investors. Deactivate it instead.';
  end if;

  delete from machines where id = p_machine_id;

  insert into audit_logs (admin_id, action, target_table, target_id, reason, before_data)
  values (v_admin, 'delete_machine', 'machines', p_machine_id::text,
          'Deleted machine ' || v_machine.name,
          to_jsonb(v_machine));
end;
$$;


-- ============================================================
-- Permissions: signed-in users only; is_admin() gates the body.
-- ============================================================
revoke execute on function public.admin_delete_machine(uuid) from public, anon;
grant execute on function public.admin_delete_machine(uuid) to authenticated;

-- ============================================================
-- 0008_site_settings.sql
-- ============================================================
-- Public site text the owner edits in Admin -> Settings (today: the support
-- contact shown in the landing-page footer and the login help). Everyone may
-- read it, including visitors who are not signed in; only an admin may change it.

create table public.site_settings (
  key text primary key check (key in ('support_contact')),
  value text not null default '' check (length(value) <= 500),
  updated_at timestamptz not null default now()
);

insert into public.site_settings (key, value) values ('support_contact', '')
on conflict (key) do nothing;

alter table public.site_settings enable row level security;

create policy site_settings_public_select on public.site_settings for select to anon, authenticated
  using (true);

create policy site_settings_admin_update on public.site_settings for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ============================================================
-- 0009_api_grants.sql
-- ============================================================
-- Explicit Data API privileges. Older Supabase projects grant these by default;
-- newer ones may not, and then every query from the app fails with "permission
-- denied". Row Level Security is enabled on every table (0001-0008), so these
-- grants open nothing by themselves: the policies still decide which rows each
-- role can read or change, and tables without a write policy stay read-only.
-- Function EXECUTE rights are granted per function in each migration.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant select on all tables in schema public to anon;

grant usage, select on all sequences in schema public to authenticated, service_role;

-- ============================================================
-- 0010_countries.sql
-- ============================================================
-- Countries and per-country payment methods, managed by the admin.
--
-- 1. countries: the franc-CFA countries the platform can serve. Only Cameroon is
--    switched on; the admin enables others in Admin > Settings. Nigeria, Ghana
--    and France (in the sign-up picker before) are not CFA countries and are not
--    seeded: the currency check only allows XAF / XOF.
-- 2. payment_methods.country_iso: every method belongs to one country. The three
--    methods from 0001 are Cameroon's. Admins can now add methods (codes such as
--    'orange_money_ci') and delete ones nothing refers to.
-- 3. profiles.country_iso: set at sign-up from the phone's dial code. Sign-up
--    with a phone from a country that is not enabled is refused here, on the
--    server, whatever the sign-up page shows.


-- ============================================================
-- COUNTRIES
-- ============================================================
create table public.countries (
  iso2 text primary key check (iso2 ~ '^[A-Z]{2}$'),
  name text not null check (length(trim(name)) > 0),
  dial_code text not null check (dial_code ~ '^[0-9]{1,4}$'),
  currency text not null check (currency in ('XAF', 'XOF')),
  enabled boolean not null default false,
  sort_order integer not null default 0
);

-- CEMAC (XAF) and UEMOA (XOF), in the order of COUNTRIES in src/lib/phone.ts.
insert into public.countries (iso2, name, dial_code, currency, enabled, sort_order) values
  ('CM', 'Cameroon',                 '237', 'XAF', true,   1),
  ('CI', 'Côte d''Ivoire',           '225', 'XOF', false,  2),
  ('SN', 'Senegal',                  '221', 'XOF', false,  3),
  ('BJ', 'Benin',                    '229', 'XOF', false,  4),
  ('BF', 'Burkina Faso',             '226', 'XOF', false,  5),
  ('ML', 'Mali',                     '223', 'XOF', false,  6),
  ('NE', 'Niger',                    '227', 'XOF', false,  7),
  ('TG', 'Togo',                     '228', 'XOF', false,  8),
  ('GW', 'Guinea-Bissau',            '245', 'XOF', false,  9),
  ('GA', 'Gabon',                    '241', 'XAF', false, 10),
  ('CG', 'Congo',                    '242', 'XAF', false, 11),
  ('TD', 'Chad',                     '235', 'XAF', false, 12),
  ('CF', 'Central African Republic', '236', 'XAF', false, 13),
  ('GQ', 'Equatorial Guinea',        '240', 'XAF', false, 14);

alter table public.countries enable row level security;

-- Visitors (the sign-up page) and users see the countries that are switched on.
create policy countries_public_select on public.countries for select to anon, authenticated
  using (enabled);
create policy countries_admin_select on public.countries for select to authenticated
  using (public.is_admin());
create policy countries_admin_update on public.countries for update to authenticated
  using (public.is_admin()) with check (public.is_admin());


-- ============================================================
-- PAYMENT METHODS PER COUNTRY
-- The server that matches forwarded SMS reads
--   select code, country_iso, operator, account_number, deposits_enabled from payment_methods
-- (account_number = the merchant number the money lands on). Keep these names.
-- ============================================================
alter table public.payment_methods
  add column country_iso text not null default 'CM' references public.countries(iso2);

create index payment_methods_country_idx on public.payment_methods (country_iso, sort_order);

-- Updates were already allowed (0001). Admins may now also add and remove methods.
create policy payment_methods_admin_insert on public.payment_methods for insert to authenticated
  with check (public.is_admin());
create policy payment_methods_admin_delete on public.payment_methods for delete to authenticated
  using (public.is_admin());

-- A method that money has moved through stays: deposits, withdrawals and SMS
-- payments point to it. The foreign keys would refuse anyway; this says why.
-- Security definer so the check sees every row, not only those RLS shows.
create or replace function public.payment_methods_guard_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from deposits where method = old.code)
     or exists (select 1 from withdrawals where payout_method = old.code)
     or exists (select 1 from sms_payments where provider = old.code) then
    raise exception 'This payment method has deposits or withdrawals. Turn it off instead of deleting it.';
  end if;
  return old;
end;
$$;

create trigger payment_methods_guard_delete
  before delete on public.payment_methods
  for each row execute function public.payment_methods_guard_delete();

revoke execute on function public.payment_methods_guard_delete() from public, anon, authenticated;


-- ============================================================
-- PROFILES.COUNTRY_ISO
-- Null for accounts created without a phone (e.g. by an admin).
-- ============================================================
alter table public.profiles
  add column country_iso text references public.countries(iso2);

create index profiles_country_idx on public.profiles (country_iso);


-- ============================================================
-- SIGN-UP (replaces the 0001 version)
-- The country is the longest dial code the phone starts with. A phone from a
-- country that is missing or not enabled is refused, so the account is not
-- created (Supabase Auth reports "Database error saving new user").
-- Let through:
--   * no phone in raw_user_meta_data (accounts an admin creates by hand);
--   * raw_app_meta_data.country_check = 'skip', which only the service role can
--     set (Admin API createUser), for an account the owner opens on purpose.
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
  v_digits text;
  v_country_iso text;
  v_enabled boolean;
begin
  v_phone := nullif(trim(coalesce(new.raw_user_meta_data->>'phone', '')), '');

  if v_phone is not null then
    v_digits := regexp_replace(v_phone, '\D', '', 'g');

    select c.iso2, c.enabled into v_country_iso, v_enabled
      from countries c
     where v_digits <> '' and v_digits like c.dial_code || '%'
     order by length(c.dial_code) desc, c.sort_order, c.iso2
     limit 1;

    if coalesce(new.raw_app_meta_data->>'country_check', '') <> 'skip'
       and (v_country_iso is null or not coalesce(v_enabled, false)) then
      raise exception 'Sign-up is not available in this country yet.';
    end if;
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
-- Data API privileges for the new table: 0009 granted on the tables that
-- existed then. Same statements again; RLS above still decides the rows.
-- ============================================================
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant select on all tables in schema public to anon;

grant usage, select on all sequences in schema public to authenticated, service_role;

-- ============================================================
-- 0011_withdrawal_country.sql
-- ============================================================
-- Withdrawals per country.
--
-- 0010 gave every payment method a country (payment_methods.country_iso) and
-- every account the country of its phone (profiles.country_iso). The withdraw
-- page now lists only the methods of the customer's country; this makes the
-- server refuse the others too, whatever the client sends.
--
-- request_withdrawal is the 0002 version, copied verbatim, with one added check
-- (marked 0011 below): the payout method must belong to the user's country. A
-- profile without a country (an account made without a phone) counts as
-- Cameroon, the same fallback the withdraw and deposit pages use. A method with
-- withdrawals switched off is still refused by the 0002 check, with its 0002
-- message. Same signature, so the frontend call and the grants are unchanged.


-- ============================================================
-- REQUEST WITHDRAWAL (replaces the 0002 version)
-- The fee is computed here from withdrawal_rules; the client value is ignored.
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

  if not (extract(isodow from now())::smallint = any(v_rules.allowed_weekdays)) then
    raise exception 'Withdrawals are not available today.';
  end if;

  if v_rules.lock_days > 0 and exists (
    select 1 from deposits
     where user_id = p_user_id and status = 'approved'
       and reviewed_at > now() - make_interval(days => v_rules.lock_days)
  ) then
    raise exception 'Funds are locked for % days after a deposit.', v_rules.lock_days;
  end if;

  if v_rules.kyc_threshold_cents > 0 and p_amount_cents >= v_rules.kyc_threshold_cents
     and v_profile.kyc_status <> 'verified' then
    raise exception 'KYC verification required for this amount.';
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

  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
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
-- Permissions, as in 0002: signed-in users only (never anonymous visitors).
-- create or replace keeps them; restated so this file is complete on its own.
-- ============================================================
revoke execute on function public.request_withdrawal(uuid, bigint, bigint, text, text, text) from public, anon;
grant execute on function public.request_withdrawal(uuid, bigint, bigint, text, text, text) to authenticated;

-- ============================================================
-- 0012_payment_security.sql
-- ============================================================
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

-- ============================================================
-- 0013_reward_watch_time.sql
-- ============================================================
-- Server-side watch time for video rewards, and daily caps for videos and tasks.
--
-- Before this migration only the browser timer decided when a video reward
-- could be claimed: anyone could call claim_video_reward straight away, and
-- videos.daily_cap was never checked. Now:
--
--   * start_video_view records, on the server, when the user started a video.
--     One watch at a time per user: starting another video replaces the
--     previous start. Starting the same video again keeps the original time,
--     so reloading the page does not reset the countdown.
--   * claim_video_reward pays only when that start row exists for this video
--     and at least duration_sec has passed since it (2 seconds of tolerance for
--     network delay). The start row is used up by the claim.
--   * Daily caps ("Maximum rewarded views per user per day" in Admin > Videos):
--     a reward is refused when the user already received daily_cap rewards of
--     that kind in the rolling last 24 hours, counted from ledger_entries, the
--     same window and source as the casino daily loss limit (0005).
--     Videos use videos.daily_cap (0001); tasks had no cap, so tasks.daily_cap
--     is added with the same default of 5.
--
-- Signatures and return types of claim_video_reward and complete_task are
-- unchanged. A client that never calls start_video_view (the frontend deployed
-- before this migration) is refused with "Start the video before claiming the
-- reward." until the new frontend is live.


-- ============================================================
-- WATCH SESSIONS: one row per user, the video being watched now
-- ============================================================
create table if not exists public.video_watch_sessions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  started_at timestamptz not null default now()
);

alter table public.video_watch_sessions enable row level security;

-- Users read their own row (the videos page uses it); admins read all.
-- No insert/update/delete policy: rows are written only by the RPCs below.
create policy video_watch_sessions_select on public.video_watch_sessions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Belt and braces on top of RLS: the API roles cannot write this table at all.
revoke all on public.video_watch_sessions from anon;
revoke insert, update, delete, truncate on public.video_watch_sessions from authenticated;
grant select on public.video_watch_sessions to authenticated;
grant select, insert, update, delete on public.video_watch_sessions to service_role;


-- ============================================================
-- TASK DAILY CAP (videos.daily_cap already exists since 0001)
-- ============================================================
alter table public.tasks
  add column if not exists daily_cap integer not null default 5 check (daily_cap > 0);


-- ============================================================
-- REWARDS RECEIVED IN THE LAST 24 HOURS (internal)
-- ============================================================
create or replace function public.reward_count_24h(p_user_id uuid, p_entry_type text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
    from public.ledger_entries
   where user_id = p_user_id
     and entry_type = p_entry_type
     and created_at > now() - interval '24 hours';
$$;


-- ============================================================
-- START VIDEO VIEW
-- Returns { video_id, started_at, required_seconds, remaining_seconds }.
-- ============================================================
create or replace function public.start_video_view(
  p_user_id uuid,
  p_video_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_video record;
  v_started_at timestamptz;
  v_remaining integer;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select * into v_video from videos where id = p_video_id and active;
  if not found then raise exception 'Video not available.'; end if;

  -- Refuse up front what the claim would refuse anyway, so nobody watches for nothing.
  if exists (select 1 from video_views where user_id = p_user_id and video_id = p_video_id and rewarded) then
    raise exception 'Already claimed.';
  end if;
  if public.reward_count_24h(p_user_id, 'video_reward') >= v_video.daily_cap then
    raise exception 'Daily video reward limit reached: % per 24 hours.', v_video.daily_cap;
  end if;

  insert into video_watch_sessions as s (user_id, video_id, started_at)
  values (p_user_id, p_video_id, now())
  on conflict (user_id) do update
    set video_id = excluded.video_id,
        started_at = case when s.video_id = excluded.video_id then s.started_at else excluded.started_at end
  returning s.started_at into v_started_at;

  v_remaining := greatest(0, ceil(v_video.duration_sec - extract(epoch from (now() - v_started_at))))::integer;

  return jsonb_build_object(
    'video_id', p_video_id,
    'started_at', v_started_at,
    'required_seconds', v_video.duration_sec,
    'remaining_seconds', v_remaining
  );
end;
$$;


-- ============================================================
-- CLAIM VIDEO REWARD (same signature as 0002; adds watch time and daily cap)
-- ============================================================
create or replace function public.claim_video_reward(
  p_user_id uuid,
  p_video_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_video record;
  v_balance bigint;
  v_new_balance bigint;
  v_started_at timestamptz;
  v_elapsed numeric;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select * into v_video from videos where id = p_video_id and active;
  if not found then raise exception 'Video not available.'; end if;

  -- Lock the wallet first: a second claim sent at the same moment waits here,
  -- then sees rewarded = true (or the cap reached) below and is refused instead
  -- of paying twice.
  select balance_cents into v_balance from wallets where user_id = p_user_id for update;

  if exists (select 1 from video_views where user_id = p_user_id and video_id = p_video_id and rewarded) then
    raise exception 'Already claimed.';
  end if;

  -- Watch time, measured by the server from start_video_view.
  select started_at into v_started_at
    from video_watch_sessions
   where user_id = p_user_id and video_id = p_video_id;
  if not found then
    raise exception 'Start the video before claiming the reward.';
  end if;
  v_elapsed := extract(epoch from (now() - v_started_at));
  if v_elapsed + 2 < v_video.duration_sec then
    raise exception 'Keep watching: % seconds left.', greatest(1, ceil(v_video.duration_sec - v_elapsed))::integer;
  end if;

  -- Daily cap, counted under the wallet lock so parallel claims cannot overshoot it.
  if public.reward_count_24h(p_user_id, 'video_reward') >= v_video.daily_cap then
    raise exception 'Daily video reward limit reached: % per 24 hours.', v_video.daily_cap;
  end if;

  insert into video_views (user_id, video_id, started_at, completed_at, rewarded)
  values (p_user_id, p_video_id, v_started_at, now(), true)
  on conflict (user_id, video_id) do update set completed_at = now(), rewarded = true;

  delete from video_watch_sessions where user_id = p_user_id;

  v_new_balance := v_balance + v_video.reward_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, v_video.reward_cents, v_new_balance, 'video_reward', 'videos', p_video_id::text);
end;
$$;


-- ============================================================
-- COMPLETE TASK (same signature as 0002; adds the daily cap)
-- ============================================================
create or replace function public.complete_task(
  p_user_id uuid,
  p_task_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task record;
  v_balance bigint;
  v_new_balance bigint;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select * into v_task from tasks where id = p_task_id and active;
  if not found then raise exception 'Task not available.'; end if;

  -- Same ordering as claim_video_reward: lock first, then check.
  select balance_cents into v_balance from wallets where user_id = p_user_id for update;

  if exists (select 1 from task_completions where user_id = p_user_id and task_id = p_task_id) then
    raise exception 'Already completed.';
  end if;

  if public.reward_count_24h(p_user_id, 'task_reward') >= v_task.daily_cap then
    raise exception 'Daily task reward limit reached: % per 24 hours.', v_task.daily_cap;
  end if;

  insert into task_completions (user_id, task_id) values (p_user_id, p_task_id);

  v_new_balance := v_balance + v_task.reward_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, v_task.reward_cents, v_new_balance, 'task_reward', 'tasks', p_task_id::text);
end;
$$;


-- ============================================================
-- Permissions
-- ============================================================
revoke execute on function public.reward_count_24h(uuid, text) from public, anon, authenticated;

revoke execute on function public.start_video_view(uuid, uuid) from public, anon;
revoke execute on function public.claim_video_reward(uuid, uuid) from public, anon;
revoke execute on function public.complete_task(uuid, uuid) from public, anon;

grant execute on function public.start_video_view(uuid, uuid) to authenticated;
grant execute on function public.claim_video_reward(uuid, uuid) to authenticated;
grant execute on function public.complete_task(uuid, uuid) to authenticated;

-- ============================================================
-- 0014_casino_seed_commitment.sql
-- ============================================================
-- Provably fair, for real: commit-reveal server seeds.
--
-- Until now every bet drew a fresh server seed and stored it on the round in the
-- same call, so the player first saw the seed (and its hash) after the result:
-- nothing proved the seed had been fixed before the bet. From this migration on:
--
--   1. Each player has one ACTIVE seed pair: a secret server seed, its SHA-256 hash
--      (the commitment, shown before any bet), a client seed the player may choose,
--      and a nonce that counts the bets made with the pair.
--   2. Every game uses the active pair with its next nonce. The round stores the
--      hash, the client seed and the nonce, never the server seed.
--   3. casino_rotate_seed reveals the old server seed, writes it onto every round
--      played with it, and commits a new pair. The player checks that
--      sha256(revealed seed) equals the hash shown earlier, then recomputes rounds.
--
-- Outcome recipe (fair_uint32 from 0002, same formulas as 0002/0003):
--   n(message) = first 32 bits of HMAC-SHA256(key = server seed, message), both as
--                UTF-8 text, read as an unsigned big-endian integer
--   dice       roll   = n(client_seed || ':' || nonce) % 100 + 1
--   coin flip  side   = heads when n(client_seed || ':' || nonce) is even, else tails
--   roulette   number = n(client_seed || ':' || nonce) % 37
--   mines      tiles = [0, 1, ..., 24] (positions 1..25); for i = 1..mine_count:
--                j = i + n(client_seed || ':' || nonce || ':' || i) % (26 - i)
--                swap tiles[i] and tiles[j]; the mines are tiles[1..mine_count].
--              The board is fixed when the round starts.
--
-- Unchanged: stakes, casino_preflight (limits, self-exclusion), wallet row locks,
-- ledger entries and payouts. Game RPC signatures and return shapes are kept; the
-- returns gain server_seed_hash, client_seed and nonce. p_client_seed is still
-- validated by casino_preflight but no longer decides outcomes: the active pair's
-- client seed does (players set it with casino_rotate_seed).
--
-- Rounds played before this migration keep their own per-round seeds.
--
-- Also here: the Money Wheel (play_wheel), the fifth game, built on the same
-- committed pairs. See the MONEY WHEEL section below.


-- ============================================================
-- SEED PAIRS
-- ============================================================
create table public.casino_seeds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  server_seed text not null,
  server_seed_hash text not null,
  client_seed text not null check (client_seed ~ '^[A-Za-z0-9._-]{1,64}$'),
  nonce integer not null default 0 check (nonce >= 0),  -- next nonce = bets made so far
  created_at timestamptz not null default now(),
  revealed_at timestamptz                                -- null = the active pair
);

create unique index casino_seeds_one_active_idx on public.casino_seeds (user_id) where revealed_at is null;
create index casino_seeds_user_revealed_idx on public.casino_seeds (user_id, revealed_at desc);

alter table public.casino_seeds enable row level security;

-- A player reads her own pairs once they are revealed. The active pair (whose
-- server seed would predict her next results) is readable by nobody through the
-- API: casino_get_seed_commitment exposes only its hash, client seed and nonce.
create policy casino_seeds_select_revealed on public.casino_seeds for select to authenticated
  using (user_id = auth.uid() and revealed_at is not null);

revoke all on public.casino_seeds from anon, authenticated;
grant select on public.casino_seeds to authenticated;

alter table public.casino_rounds
  add column if not exists seed_id uuid references public.casino_seeds(id) on delete set null;
create index if not exists casino_rounds_seed_idx on public.casino_rounds (seed_id) where seed_id is not null;


-- ============================================================
-- NEW PAIR (internal). Returns the new row, or a row of nulls when the user
-- already has an active pair.
-- ============================================================
create or replace function public.casino_new_seed_pair(p_user_id uuid, p_client_seed text)
returns public.casino_seeds
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_server_seed text := encode(gen_random_bytes(32), 'hex');
  v_row public.casino_seeds;
begin
  insert into casino_seeds (user_id, server_seed, server_seed_hash, client_seed, created_at)
  values (p_user_id, v_server_seed, encode(sha256(convert_to(v_server_seed, 'UTF8')), 'hex'),
          coalesce(p_client_seed, encode(gen_random_bytes(8), 'hex')), clock_timestamp())
  on conflict (user_id) where revealed_at is null do nothing
  returning * into v_row;
  return v_row;
end;
$$;


-- ============================================================
-- LOCK THE ACTIVE PAIR (internal), creating it on first use.
-- ============================================================
create or replace function public.casino_lock_active_seed(p_user_id uuid)
returns public.casino_seeds
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.casino_seeds;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select * into v_row from casino_seeds
   where user_id = p_user_id and revealed_at is null
   for update;
  if not found then
    perform public.casino_new_seed_pair(p_user_id, null);
    select * into v_row from casino_seeds
     where user_id = p_user_id and revealed_at is null
     for update;
    if not found then raise exception 'No active seed pair.'; end if;
  end if;
  return v_row;
end;
$$;


-- ============================================================
-- TAKE THE NEXT NONCE (internal). Returns the pair as it was before the bet:
-- its nonce field is the nonce this bet uses. The increment rolls back with
-- the bet if the bet fails.
-- ============================================================
create or replace function public.casino_take_nonce(p_user_id uuid)
returns public.casino_seeds
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.casino_seeds;
begin
  v_row := public.casino_lock_active_seed(p_user_id);
  update casino_seeds set nonce = nonce + 1 where id = v_row.id;
  return v_row;
end;
$$;


-- ============================================================
-- OPEN ROUND (internal). Replaces the 0003 version, which took a per-round
-- server seed and stored it on the round. Debits the stake, records the round
-- with the commitment only, writes the ledger; returns (round_id, balance after stake).
-- ============================================================
drop function if exists public.casino_open_round(uuid, uuid, bigint, text, text, integer, bigint, jsonb);

create or replace function public.casino_open_round(
  p_user_id uuid,
  p_game_id uuid,
  p_stake_cents bigint,
  p_seed public.casino_seeds,
  p_payout_cents bigint,
  p_result jsonb,
  out round_id uuid,
  out balance_after bigint
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_balance bigint;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;
  if p_seed.user_id is distinct from p_user_id then raise exception 'Not authorized.'; end if;

  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  if v_balance < p_stake_cents then raise exception 'Insufficient balance.'; end if;

  balance_after := v_balance - p_stake_cents;
  update wallets set balance_cents = balance_after, updated_at = now() where user_id = p_user_id;

  insert into casino_rounds (user_id, game_id, stake_cents, payout_cents, server_seed_hash, server_seed,
                             client_seed, nonce, seed_id, result)
  values (p_user_id, p_game_id, p_stake_cents, p_payout_cents, p_seed.server_seed_hash, null,
          p_seed.client_seed, p_seed.nonce, p_seed.id, p_result)
  returning id into round_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, -p_stake_cents, balance_after, 'casino_stake', 'casino_rounds', round_id::text);
end;
$$;


-- ============================================================
-- PLAY DICE (signature of 0002/0005)
-- ============================================================
create or replace function public.play_dice(
  p_user_id uuid,
  p_game_id uuid,
  p_stake_cents bigint,
  p_client_seed text,
  p_target integer,
  p_bet_over boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_game casino_games;
  v_seed casino_seeds;
  v_balance bigint;
  v_new_balance bigint;
  v_roll integer;
  v_won boolean;
  v_win_chance numeric;
  v_multiplier numeric;
  v_payout bigint := 0;
  v_round_id uuid;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  -- Casino flag, frozen account, self-exclusion, daily loss limit, bet range, client seed.
  v_game := public.casino_preflight(p_user_id, p_game_id, p_stake_cents, p_client_seed);
  if p_target is null or p_target < 2 or p_target > 98 then raise exception 'Target must be between 2 and 98.'; end if;

  v_seed := public.casino_take_nonce(p_user_id);
  v_roll := (public.fair_uint32(v_seed.server_seed, v_seed.client_seed || ':' || v_seed.nonce) % 100)::integer + 1;

  if p_bet_over then
    v_won := v_roll > p_target;
    v_win_chance := 100 - p_target;
  else
    v_won := v_roll < p_target;
    v_win_chance := p_target - 1;
  end if;

  v_multiplier := (100.0 / v_win_chance) * ((10000 - v_game.house_edge_bps)::numeric / 10000);
  if v_won then v_payout := floor(p_stake_cents::numeric * v_multiplier); end if;

  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  if v_balance < p_stake_cents then raise exception 'Insufficient balance.'; end if;

  v_new_balance := v_balance - p_stake_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into casino_rounds (user_id, game_id, stake_cents, payout_cents, server_seed_hash, server_seed,
                             client_seed, nonce, seed_id, result)
  values (p_user_id, p_game_id, p_stake_cents, v_payout, v_seed.server_seed_hash, null,
          v_seed.client_seed, v_seed.nonce, v_seed.id,
    jsonb_build_object('game_type', 'dice', 'roll', v_roll, 'target', p_target, 'bet_over', p_bet_over,
                       'won', v_won, 'multiplier', round(v_multiplier, 4)))
  returning id into v_round_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, -p_stake_cents, v_new_balance, 'casino_stake', 'casino_rounds', v_round_id::text);

  if v_payout > 0 then
    v_new_balance := v_new_balance + v_payout;
    update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;
    insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
    values (p_user_id, v_payout, v_new_balance, 'casino_win', 'casino_rounds', v_round_id::text);
  end if;

  return jsonb_build_object('round_id', v_round_id, 'roll', v_roll, 'won', v_won, 'payout', v_payout,
                            'server_seed_hash', v_seed.server_seed_hash,
                            'client_seed', v_seed.client_seed, 'nonce', v_seed.nonce);
end;
$$;


-- ============================================================
-- PLAY COINFLIP (signature of 0003)
-- ============================================================
create or replace function public.play_coinflip(
  p_user_id uuid,
  p_game_id uuid,
  p_stake_cents bigint,
  p_client_seed text,
  p_choice text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_game casino_games;
  v_seed casino_seeds;
  v_side text;
  v_won boolean;
  v_multiplier numeric;
  v_payout bigint := 0;
  v_round record;
begin
  v_game := public.casino_preflight(p_user_id, p_game_id, p_stake_cents, p_client_seed);
  if p_choice not in ('heads', 'tails') then raise exception 'Invalid choice.'; end if;

  v_seed := public.casino_take_nonce(p_user_id);
  v_side := case when public.fair_uint32(v_seed.server_seed, v_seed.client_seed || ':' || v_seed.nonce) % 2 = 0
                 then 'heads' else 'tails' end;
  v_won := v_side = p_choice;
  v_multiplier := 2 * ((10000 - v_game.house_edge_bps)::numeric / 10000);
  if v_won then v_payout := floor(p_stake_cents::numeric * v_multiplier); end if;

  select * into v_round from public.casino_open_round(
    p_user_id, p_game_id, p_stake_cents, v_seed, v_payout,
    jsonb_build_object('game_type', 'coinflip', 'side', v_side, 'choice', p_choice,
                       'won', v_won, 'multiplier', round(v_multiplier, 4)));

  if v_payout > 0 then perform public.casino_pay_win(p_user_id, v_round.round_id, v_payout); end if;

  return jsonb_build_object('round_id', v_round.round_id, 'side', v_side, 'won', v_won, 'payout', v_payout,
                            'server_seed_hash', v_seed.server_seed_hash,
                            'client_seed', v_seed.client_seed, 'nonce', v_seed.nonce);
end;
$$;


-- ============================================================
-- START MINES (signature of 0003). The board is drawn here, once, from the
-- committed seed and this round's nonce.
-- ============================================================
create or replace function public.start_mines(
  p_user_id uuid,
  p_game_id uuid,
  p_stake_cents bigint,
  p_client_seed text,
  p_mine_count integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_game casino_games;
  v_seed casino_seeds;
  v_tiles integer[] := array(select generate_series(0, 24));
  v_i integer;
  v_j integer;
  v_tmp integer;
  v_round record;
begin
  v_game := public.casino_preflight(p_user_id, p_game_id, p_stake_cents, p_client_seed);
  if p_mine_count is null or p_mine_count < 1 or p_mine_count > 24 then
    raise exception 'Mine count must be 1-24.';
  end if;

  if exists (
    select 1 from casino_rounds
     where user_id = p_user_id and result->>'game_type' = 'mines' and result->>'status' = 'active'
  ) then
    raise exception 'Finish your current Mines game first.';
  end if;

  v_seed := public.casino_take_nonce(p_user_id);
  for v_i in 1..p_mine_count loop
    v_j := v_i + (public.fair_uint32(v_seed.server_seed,
                    v_seed.client_seed || ':' || v_seed.nonce || ':' || v_i) % (26 - v_i))::integer;
    v_tmp := v_tiles[v_i];
    v_tiles[v_i] := v_tiles[v_j];
    v_tiles[v_j] := v_tmp;
  end loop;

  select * into v_round from public.casino_open_round(
    p_user_id, p_game_id, p_stake_cents, v_seed, 0,
    jsonb_build_object(
      'game_type', 'mines',
      'mine_count', p_mine_count,
      'mine_positions', to_jsonb(v_tiles[1:p_mine_count]),
      'revealed', '[]'::jsonb,
      'status', 'active',
      'house_edge_bps', v_game.house_edge_bps
    ));

  return jsonb_build_object('round_id', v_round.round_id,
                            'server_seed_hash', v_seed.server_seed_hash,
                            'client_seed', v_seed.client_seed, 'nonce', v_seed.nonce);
end;
$$;


-- ============================================================
-- PLAY ROULETTE (signature of 0003; single-zero wheel, 0-36)
-- ============================================================
create or replace function public.play_roulette(
  p_user_id uuid,
  p_game_id uuid,
  p_stake_cents bigint,
  p_client_seed text,
  p_bet_type text,
  p_bet_value integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_game casino_games;
  v_seed casino_seeds;
  v_number integer;
  v_color text;
  v_won boolean;
  v_multiplier integer;
  v_payout bigint := 0;
  v_round record;
  v_red integer[] := array[1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];
begin
  v_game := public.casino_preflight(p_user_id, p_game_id, p_stake_cents, p_client_seed);
  if p_bet_type not in ('red', 'black', 'green', 'odd', 'even', '1-18', '19-36', 'number') then
    raise exception 'Invalid bet type.';
  end if;
  if p_bet_type = 'number' and (p_bet_value is null or p_bet_value < 0 or p_bet_value > 36) then
    raise exception 'Pick a number from 0 to 36.';
  end if;

  v_seed := public.casino_take_nonce(p_user_id);
  v_number := (public.fair_uint32(v_seed.server_seed, v_seed.client_seed || ':' || v_seed.nonce) % 37)::integer;
  v_color := case when v_number = 0 then 'green'
                  when v_number = any(v_red) then 'red'
                  else 'black' end;

  case p_bet_type
    when 'red'    then v_won := v_color = 'red';   v_multiplier := 2;
    when 'black'  then v_won := v_color = 'black'; v_multiplier := 2;
    when 'green'  then v_won := v_number = 0;      v_multiplier := 36;
    when 'odd'    then v_won := v_number > 0 and v_number % 2 = 1; v_multiplier := 2;
    when 'even'   then v_won := v_number > 0 and v_number % 2 = 0; v_multiplier := 2;
    when '1-18'   then v_won := v_number between 1 and 18;  v_multiplier := 2;
    when '19-36'  then v_won := v_number between 19 and 36; v_multiplier := 2;
    when 'number' then v_won := v_number = p_bet_value;     v_multiplier := 36;
  end case;

  if v_won then v_payout := p_stake_cents * v_multiplier; end if;

  select * into v_round from public.casino_open_round(
    p_user_id, p_game_id, p_stake_cents, v_seed, v_payout,
    jsonb_build_object('game_type', 'roulette', 'number', v_number, 'color', v_color,
                       'bet_type', p_bet_type, 'bet_value', p_bet_value,
                       'won', v_won, 'multiplier', v_multiplier));

  if v_payout > 0 then perform public.casino_pay_win(p_user_id, v_round.round_id, v_payout); end if;

  return jsonb_build_object('round_id', v_round.round_id, 'number', v_number, 'color', v_color,
                            'won', v_won, 'payout', v_payout,
                            'server_seed_hash', v_seed.server_seed_hash,
                            'client_seed', v_seed.client_seed, 'nonce', v_seed.nonce);
end;
$$;


-- ============================================================
-- GET SEED COMMITMENT
-- The active pair's hash, client seed and next nonce (never its server seed),
-- plus the most recently revealed pair, if any. Creates the first pair.
-- ============================================================
create or replace function public.casino_get_seed_commitment(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_active public.casino_seeds;
  v_prev public.casino_seeds;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select * into v_active from casino_seeds where user_id = p_user_id and revealed_at is null;
  if not found then
    perform public.casino_new_seed_pair(p_user_id, null);
    select * into v_active from casino_seeds where user_id = p_user_id and revealed_at is null;
  end if;

  select * into v_prev from casino_seeds
   where user_id = p_user_id and revealed_at is not null
   order by revealed_at desc
   limit 1;

  return jsonb_build_object(
    'server_seed_hash', v_active.server_seed_hash,
    'client_seed', v_active.client_seed,
    'nonce', v_active.nonce,
    'created_at', v_active.created_at,
    'previous', case when v_prev.id is null then null else jsonb_build_object(
      'server_seed', v_prev.server_seed,
      'server_seed_hash', v_prev.server_seed_hash,
      'client_seed', v_prev.client_seed,
      'nonce', v_prev.nonce,
      'created_at', v_prev.created_at,
      'revealed_at', v_prev.revealed_at
    ) end
  );
end;
$$;


-- ============================================================
-- ROTATE SEED
-- Reveals the active server seed (with its hash, client seed and final nonce =
-- number of bets made with it), writes it onto the rounds it decided, and commits
-- a new pair with nonce 0. p_client_seed: the new client seed, or null for a
-- random one. Refused while a Mines board drawn from the current seed is open.
-- Returns the same shape as casino_get_seed_commitment; "previous" is the pair
-- just revealed.
-- ============================================================
create or replace function public.casino_rotate_seed(p_user_id uuid, p_client_seed text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_old public.casino_seeds;
  v_new public.casino_seeds;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;
  if p_client_seed is not null and p_client_seed !~ '^[A-Za-z0-9._-]{1,64}$' then
    raise exception 'Invalid client seed.';
  end if;

  -- The profile row lock casino_preflight takes: a rotation never interleaves with a bet.
  perform 1 from profiles where id = p_user_id for update;
  if not found then raise exception 'Profile not found.'; end if;

  if exists (
    select 1 from casino_rounds
     where user_id = p_user_id and result->>'game_type' = 'mines' and result->>'status' = 'active'
  ) then
    raise exception 'Finish your current Mines game first.';
  end if;

  v_old := public.casino_lock_active_seed(p_user_id);

  update casino_seeds set revealed_at = clock_timestamp() where id = v_old.id
  returning * into v_old;
  update casino_rounds set server_seed = v_old.server_seed where seed_id = v_old.id;

  v_new := public.casino_new_seed_pair(p_user_id, p_client_seed);
  if v_new.id is null then raise exception 'No active seed pair.'; end if;

  return jsonb_build_object(
    'server_seed_hash', v_new.server_seed_hash,
    'client_seed', v_new.client_seed,
    'nonce', v_new.nonce,
    'created_at', v_new.created_at,
    'previous', jsonb_build_object(
      'server_seed', v_old.server_seed,
      'server_seed_hash', v_old.server_seed_hash,
      'client_seed', v_old.client_seed,
      'nonce', v_old.nonce,
      'created_at', v_old.created_at,
      'revealed_at', v_old.revealed_at
    )
  );
end;
$$;


-- ============================================================
-- MONEY WHEEL
--
-- Config lives on the game's casino_games row (slug 'wheel'), edited in
-- Admin -> Casino: enabled, min / max bet, house edge (0 to 10 %), and two
-- columns only the wheel uses:
--   max_win_cents           highest payout of one spin; a larger result is paid
--                           at this amount (null = no cap). Shown to players.
--   daily_payout_cap_cents  most the wheel may pay out net of stakes (payouts
--                           minus stakes, all players, rolling 24 hours). A spin
--                           whose best case would cross it is refused, so the
--                           cap is never exceeded and no result is ever cut
--                           after the spin (null = no cap).
--
-- Segments (casino_wheel_segments). Weights sum to 10 000 and are computed from
-- the edge e (basis points) so that the return to player is exactly 1 - e:
--   segment  multiplier  weight
--      0        0x       4000 + 2e
--      1        0.5x     2000 - 2e
--      2        1.2x     1000
--      3        1.5x     1000
--      4        2x       1000
--      5        3x        600
--      6        5x        300
--      7       10x        100
--   sum(weight x multiplier) / 10 000 = (100 000 000 - 10 000 e) / 10 000 / 10 000 = 1 - e / 10 000.
-- At the default 5 % edge: 0x 50 %, 0.5x 10 %, then 10 / 10 / 10 / 6 / 3 / 1 %.
-- Six spins in ten pay back less than the stake at every allowed edge.
--
-- Outcome: roll = n(client_seed || ':' || nonce) % 10 000 (n as in the recipe at
-- the top); walking the segments in order 0..7, the roll lands in the first one
-- whose cumulative weight exceeds it. Payout = floor(stake x multiplier), then
-- the max-win cap. The round stores roll, segment, multiplier and the edge used.
-- ============================================================

alter table public.casino_games
  add column if not exists max_win_cents bigint
    check (max_win_cents is null or max_win_cents > 0),
  add column if not exists daily_payout_cap_cents bigint
    check (daily_payout_cap_cents is null or daily_payout_cap_cents > 0);

-- The segment formula only works from 0 to 10 % (the 0.5x weight would go negative).
alter table public.casino_games
  add constraint casino_games_wheel_edge_check check (slug <> 'wheel' or house_edge_bps between 0 and 1000);

create index if not exists casino_rounds_game_created_idx on public.casino_rounds (game_id, created_at desc);

insert into public.casino_games (slug, name, house_edge_bps, min_bet_cents, max_bet_cents, enabled,
                                 max_win_cents, daily_payout_cap_cents)
values ('wheel', 'Money Wheel', 500, 10000, 1000000, false, 10000000, 100000000)
on conflict (slug) do nothing;


create or replace function public.casino_wheel_segments(p_house_edge_bps integer)
returns table (segment integer, multiplier_bps integer, weight integer)
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_house_edge_bps is null or p_house_edge_bps < 0 or p_house_edge_bps > 1000 then
    raise exception 'Wheel house edge must be between 0 and 10%%.';
  end if;
  return query values
    (0,      0, 4000 + 2 * p_house_edge_bps),
    (1,   5000, 2000 - 2 * p_house_edge_bps),
    (2,  12000, 1000),
    (3,  15000, 1000),
    (4,  20000, 1000),
    (5,  30000,  600),
    (6,  50000,  300),
    (7, 100000,  100);
end;
$$;


create or replace function public.play_wheel(
  p_user_id uuid,
  p_stake_cents bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_game casino_games;
  v_seed casino_seeds;
  v_roll integer;
  v_segment integer;
  v_multiplier_bps integer;
  v_top_bps integer;
  v_raw bigint;
  v_payout bigint;
  v_capped boolean := false;
  v_best bigint;
  v_net_24h bigint;
  v_round record;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select * into v_game from casino_games where slug = 'wheel';
  if not found then raise exception 'Game not available.'; end if;

  -- Casino flag, frozen account, self-exclusion, daily loss limit, bet range.
  -- The wheel takes no per-bet client seed: the committed pair's one is used.
  v_game := public.casino_preflight(p_user_id, v_game.id, p_stake_cents, 'committed-pair');

  -- One spin at a time across all players, so the daily cap cannot be crossed
  -- by two spins checked at the same moment. Re-read the config under the lock.
  select * into v_game from casino_games where id = v_game.id for update;
  if not v_game.enabled or v_game.house_edge_bps > 1000 then raise exception 'Game not available.'; end if;

  select max(s.multiplier_bps) into v_top_bps from public.casino_wheel_segments(v_game.house_edge_bps) s;

  if v_game.daily_payout_cap_cents is not null then
    select coalesce(sum(payout_cents - stake_cents), 0) into v_net_24h
      from casino_rounds
     where game_id = v_game.id and created_at > now() - interval '24 hours';
    v_best := floor(p_stake_cents::numeric * v_top_bps / 10000);
    if v_game.max_win_cents is not null then v_best := least(v_best, v_game.max_win_cents); end if;
    if v_net_24h + (v_best - p_stake_cents) > v_game.daily_payout_cap_cents then
      raise exception 'The wheel has reached its daily payout limit. Please try again later.';
    end if;
  end if;

  v_seed := public.casino_take_nonce(p_user_id);
  v_roll := (public.fair_uint32(v_seed.server_seed, v_seed.client_seed || ':' || v_seed.nonce) % 10000)::integer;

  select s.segment, s.multiplier_bps into v_segment, v_multiplier_bps
    from (select w.segment, w.multiplier_bps, sum(w.weight) over (order by w.segment) as upto
            from public.casino_wheel_segments(v_game.house_edge_bps) w) s
   where v_roll < s.upto
   order by s.segment
   limit 1;

  v_raw := floor(p_stake_cents::numeric * v_multiplier_bps / 10000);
  v_payout := v_raw;
  if v_game.max_win_cents is not null and v_raw > v_game.max_win_cents then
    v_payout := v_game.max_win_cents;
    v_capped := true;
  end if;

  select * into v_round from public.casino_open_round(
    p_user_id, v_game.id, p_stake_cents, v_seed, v_payout,
    jsonb_build_object('game_type', 'wheel', 'roll', v_roll, 'segment', v_segment,
                       'multiplier_bps', v_multiplier_bps, 'multiplier', round(v_multiplier_bps / 10000.0, 4),
                       'won', v_payout > p_stake_cents, 'capped', v_capped,
                       'max_win_cents', v_game.max_win_cents, 'house_edge_bps', v_game.house_edge_bps));

  if v_payout > 0 then perform public.casino_pay_win(p_user_id, v_round.round_id, v_payout); end if;

  return jsonb_build_object('round_id', v_round.round_id, 'roll', v_roll, 'segment', v_segment,
                            'multiplier_bps', v_multiplier_bps, 'multiplier', round(v_multiplier_bps / 10000.0, 4),
                            'won', v_payout > p_stake_cents, 'payout', v_payout, 'capped', v_capped,
                            'server_seed_hash', v_seed.server_seed_hash,
                            'client_seed', v_seed.client_seed, 'nonce', v_seed.nonce);
end;
$$;


-- ============================================================
-- Permissions. Internal helpers are not callable from the API at all; the
-- game RPCs keep their grants (create or replace preserves them).
-- ============================================================
revoke execute on function public.casino_wheel_segments(integer) from public, anon;
grant execute on function public.casino_wheel_segments(integer) to authenticated;
revoke execute on function public.play_wheel(uuid, bigint) from public, anon;
grant execute on function public.play_wheel(uuid, bigint) to authenticated;

revoke execute on function public.casino_new_seed_pair(uuid, text) from public, anon, authenticated;
revoke execute on function public.casino_lock_active_seed(uuid) from public, anon, authenticated;
revoke execute on function public.casino_take_nonce(uuid) from public, anon, authenticated;
revoke execute on function public.casino_open_round(uuid, uuid, bigint, public.casino_seeds, bigint, jsonb)
  from public, anon, authenticated;

revoke execute on function public.casino_get_seed_commitment(uuid) from public, anon;
revoke execute on function public.casino_rotate_seed(uuid, text) from public, anon;

grant execute on function public.casino_get_seed_commitment(uuid) to authenticated;
grant execute on function public.casino_rotate_seed(uuid, text) to authenticated;

-- ============================================================
-- 0015_announcement_ticker.sql
-- ============================================================
-- Announcement ticker: the scrolling strip at the top of the logged-in app.
--
-- New columns on announcements (existing rows keep working unchanged):
--   * expires_at      optional end of the announcement; after it nobody but an
--                     admin sees the row any more (null = never expires).
--   * kind            info | update | maintenance | festive | promo; sets the
--                     ticker's colour and icon label. Existing rows become 'info'.
--   * priority        higher first in the ticker (then the newest publish_at).
--   * show_in_ticker  false keeps an announcement off the strip (it still shows
--                     on the dashboard). Existing rows default to true.
--
-- Who sees what (announcements_select, replaced below):
--   * admins: every row, scheduled and expired included (Admin > Announcements);
--   * signed-in users: rows already published (publish_at <= now()), not yet
--     expired, and for their audience. audience = 'machine_holders' is now
--     enforced here, in the database: such a row is visible only to a user who
--     holds at least one active machine (user_machines.status = 'active'). The
--     subquery runs under the user's own user_machines policy, so it can only
--     ever look at her own machines. Before this migration the audience column
--     was stored but not applied anywhere.
--   * visitors who are not signed in: nothing (unchanged).
-- Writes stay admin-only (announcements_admin_write, unchanged).


-- ============================================================
-- COLUMNS
-- ============================================================
alter table public.announcements
  add column if not exists expires_at timestamptz,
  add column if not exists kind text not null default 'info',
  add column if not exists priority integer not null default 0,
  add column if not exists show_in_ticker boolean not null default true;

alter table public.announcements
  add constraint announcements_kind_check
    check (kind in ('info', 'update', 'maintenance', 'festive', 'promo')),
  add constraint announcements_expires_after_publish
    check (expires_at is null or expires_at > publish_at);


-- ============================================================
-- READ POLICY: published, unexpired, right audience (admins see all)
-- ============================================================
drop policy if exists announcements_select on public.announcements;

create policy announcements_select on public.announcements for select to authenticated
  using (
    public.is_admin()
    or (
      publish_at <= now()
      and (expires_at is null or expires_at > now())
      and (
        audience = 'all'
        or exists (
          select 1
            from public.user_machines um
           where um.user_id = (select auth.uid())
             and um.status = 'active'
        )
      )
    )
  );

-- ============================================================
-- 0016_flyers.sql
-- ============================================================
-- Flyers: promotional banners the owner designs and schedules in Admin -> Flyers.
-- They slide through the carousel at the top of the user dashboard
-- (src/components/flyers/, rendered by src/components/home/PromoCarousel.tsx).
--
-- One message per flyer: a short title, an optional one-line subtitle and at most one
-- button that links inside the app. The background is a design preset painted by the
-- app (no image needed); optionally a photo sits on the right of the flyer, either
-- one of the site's own photos (public/images, credited in src/lib/photo-credits.ts)
-- or an image the owner uploads to the public "flyers" Storage bucket.
--
--   image_path = null                         preset only
--   image_path = 'site:/images/hero-solar.jpg' a photo shipped with the site
--   image_path = '2026/1735400000-ab12cd.webp' an object in the "flyers" bucket
--
-- Users read live flyers only (active and inside their window); admins do everything.

create table public.flyers (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 40),
  subtitle text check (subtitle is null or char_length(subtitle) between 1 and 80),
  cta_label text check (cta_label is null or char_length(btrim(cta_label)) between 1 and 24),
  -- Internal paths only: '/' or '/x...'. No '//' (protocol-relative), no backslash
  -- (browsers read '/\host' as '//host'), no spaces or control characters.
  cta_href text check (cta_href is null or cta_href ~ '^/([^/\\[:space:][:cntrl:]][^\\[:space:][:cntrl:]]*)?$'),
  design text not null default 'emerald'
    check (design in ('emerald', 'gold', 'sapphire', 'crimson', 'violet', 'solar')),
  -- Optional override of the preset's accent colour, '#rrggbb'.
  accent text check (accent is null or accent ~ '^#[0-9A-Fa-f]{6}$'),
  -- A site photo ('site:/images/<name>.<ext>') or a "flyers" bucket object path.
  image_path text check (
    image_path is null
    or image_path ~ '^site:/images/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$'
    or image_path ~ '^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*\.(jpg|jpeg|png|webp)$'
  ),
  -- null = shown in every language; otherwise only to users reading that language.
  locale text check (locale is null or locale in ('fr', 'en', 'es', 'de', 'it')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint flyers_window_check check (ends_at is null or ends_at > starts_at),
  -- A button has both a label and a link, or neither.
  constraint flyers_cta_pair_check check ((cta_label is null) = (cta_href is null))
);

create index flyers_live_idx on public.flyers (sort_order, created_at) where active;

-- created_by / created_at never change; updated_at follows every edit.
create or replace function public.flyers_touch()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.flyers_touch() from public, anon, authenticated;

create trigger flyers_touch
before update on public.flyers
for each row execute function public.flyers_touch();

alter table public.flyers enable row level security;

create policy flyers_live_select on public.flyers for select to authenticated
  using (active and starts_at <= now() and (ends_at is null or ends_at > now()));

create policy flyers_admin_all on public.flyers for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Data API privileges (0009 covered the tables that existed then). RLS above decides
-- the rows; visitors who are not signed in get nothing.
revoke all on public.flyers from anon;
grant select, insert, update, delete on public.flyers to authenticated, service_role;


-- ============================================================
-- Storage: the public "flyers" bucket for uploaded flyer images.
-- Anyone may read (the dashboard loads them by public URL); only an admin may add,
-- replace or delete. JPEG, PNG or WebP, at most 1.5 MB (the admin page also shrinks
-- large photos before uploading).
--
-- Written defensively so the migration also runs on a database without the Storage
-- service (the CI test database starts Postgres only): every step checks that the
-- storage schema and columns exist, and a policy that cannot be created raises a
-- WARNING instead of failing the migration. Without its policies the bucket stays
-- closed to uploads, which is the safe way to fail. Safe to run again.
-- ============================================================
do $storage$
declare
  v_has_limits boolean;
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice '0016: no storage schema here; the flyers bucket was not created';
    return;
  end if;

  select count(*) = 3 into v_has_limits
    from information_schema.columns
   where table_schema = 'storage' and table_name = 'buckets'
     and column_name in ('public', 'file_size_limit', 'allowed_mime_types');

  if v_has_limits then
    execute $sql$
      insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('flyers', 'flyers', true, 1572864, array['image/jpeg', 'image/png', 'image/webp'])
      on conflict (id) do update
        set public = excluded.public,
            file_size_limit = excluded.file_size_limit,
            allowed_mime_types = excluded.allowed_mime_types
    $sql$;
  else
    execute $sql$
      insert into storage.buckets (id, name) values ('flyers', 'flyers')
      on conflict (id) do nothing
    $sql$;
  end if;

  begin
    execute 'drop policy if exists flyers_public_read on storage.objects';
    execute 'drop policy if exists flyers_admin_insert on storage.objects';
    execute 'drop policy if exists flyers_admin_update on storage.objects';
    execute 'drop policy if exists flyers_admin_delete on storage.objects';

    execute $sql$
      create policy flyers_public_read on storage.objects for select to anon, authenticated
        using (bucket_id = 'flyers')
    $sql$;
    execute $sql$
      create policy flyers_admin_insert on storage.objects for insert to authenticated
        with check (
          bucket_id = 'flyers'
          and public.is_admin()
          and name ~ '^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*\.(jpg|jpeg|png|webp)$'
        )
    $sql$;
    execute $sql$
      create policy flyers_admin_update on storage.objects for update to authenticated
        using (bucket_id = 'flyers' and public.is_admin())
        with check (
          bucket_id = 'flyers'
          and public.is_admin()
          and name ~ '^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*\.(jpg|jpeg|png|webp)$'
        )
    $sql$;
    execute $sql$
      create policy flyers_admin_delete on storage.objects for delete to authenticated
        using (bucket_id = 'flyers' and public.is_admin())
    $sql$;
  exception when insufficient_privilege then
    raise warning '0016: could not create the storage policies for the flyers bucket (%). Create them in Storage -> Policies: read for everyone, insert/update/delete for public.is_admin().', sqlerrm;
  end;
end
$storage$;

-- ============================================================
-- 0017_payment_hardening.sql
-- ============================================================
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

-- ============================================================
-- 0018_auto_payouts.sql
-- ============================================================
-- 0018: machine payouts run by the database every morning (pg_cron), with an
-- admin on/off switch. The payout loop moves into payouts_run(), shared by the
-- admin's confirm_payouts() and the scheduled auto_run_payouts(), so both pay
-- exactly the same way: one batch per date (payout_batches.payout_date is
-- unique), wallet row locked, ledger written.

-- ============================================================
-- 1. SETTINGS
-- ============================================================
create table if not exists public.automation_settings (
  id integer primary key default 1 check (id = 1),
  auto_payouts_enabled boolean not null default true,
  last_run_at timestamptz,
  last_run_status text,
  last_run_dates date[] not null default '{}',
  last_run_total_cents bigint not null default 0,
  last_run_count integer not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);

insert into public.automation_settings (id) values (1) on conflict (id) do nothing;

alter table public.automation_settings enable row level security;

-- Reads go through RLS (admins only); writes only through the admin RPCs below.
grant select on public.automation_settings to authenticated;
grant select, insert, update, delete on public.automation_settings to service_role;

drop policy if exists automation_settings_admin_select on public.automation_settings;
create policy automation_settings_admin_select on public.automation_settings for select to authenticated
  using (public.is_admin());


-- ============================================================
-- 2. ONE DATE (internal)
-- Returns null when the date already has a batch (admin or an earlier run).
-- ============================================================
create or replace function public.payouts_run(p_date date, p_actor uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_batch_id uuid;
  v_total bigint := 0;
  v_count integer := 0;
  v_row record;
  v_balance bigint;
  v_new_balance bigint;
  v_interest bigint;
  v_principal bigint;
  v_final boolean;
begin
  -- One payout run at a time (admin click and the morning job).
  perform pg_advisory_xact_lock(hashtext('nexis.payouts_run'));

  insert into payout_batches (payout_date, status, created_by)
  values (p_date, 'confirmed', p_actor)
  on conflict (payout_date) do nothing
  returning id into v_batch_id;

  if v_batch_id is null then
    return null;
  end if;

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
    v_count := v_count + 1;
  end loop;

  update payout_batches set total_cents = v_total where id = v_batch_id;

  insert into audit_logs (admin_id, action, target_table, target_id, reason)
  values (p_actor,
          case when p_actor is null then 'auto_payouts' else 'confirm_payouts' end,
          'payout_batches', v_batch_id::text,
          case when p_actor is null then 'Automatic payouts for ' else 'Confirmed payouts for ' end
            || p_date || ', total: ' || v_total || ' cents');

  return jsonb_build_object('batch_id', v_batch_id, 'total_cents', v_total, 'count', v_count);
end;
$$;


-- ============================================================
-- 3. ADMIN CONFIRM (same signature and errors as 0017)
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
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  if p_date is null then
    raise exception 'Choose a payout date.';
  end if;
  if p_date > (now() at time zone 'Africa/Douala')::date then
    raise exception 'Payouts cannot be confirmed for a future date.';
  end if;

  if public.payouts_run(p_date, auth.uid()) is null then
    raise exception 'Payouts for this date have already been confirmed.';
  end if;
end;
$$;


-- ============================================================
-- 4. THE MORNING RUN
-- Pays today (Cameroon) and catches up to 6 missed days, oldest first. The
-- first run after setup starts at today, never earlier.
-- ============================================================
create or replace function public.auto_run_payouts()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Africa/Douala')::date;
  v_enabled boolean;
  v_from date;
  v_day date;
  v_res jsonb;
  v_dates date[] := '{}';
  v_total bigint := 0;
  v_count integer := 0;
  v_status text;
begin
  select auto_payouts_enabled into v_enabled from automation_settings where id = 1;

  if not coalesce(v_enabled, false) then
    update automation_settings
       set last_run_at = now(), last_run_status = 'paused', last_run_dates = '{}',
           last_run_total_cents = 0, last_run_count = 0
     where id = 1;
    return jsonb_build_object('status', 'paused');
  end if;

  begin
    select greatest(v_today - 6, coalesce(max(payout_date) + 1, v_today))
      into v_from
      from payout_batches
     where payout_date <= v_today;

    v_day := v_from;
    while v_day <= v_today loop
      v_res := public.payouts_run(v_day, null);
      if v_res is not null then
        v_dates := v_dates || v_day;
        v_total := v_total + (v_res->>'total_cents')::bigint;
        v_count := v_count + (v_res->>'count')::integer;
      end if;
      v_day := v_day + 1;
    end loop;

    v_status := case when cardinality(v_dates) = 0 then 'nothing_due' else 'paid' end;
  exception when others then
    -- Everything paid in this run is rolled back with the error; record why.
    v_status := 'error: ' || left(sqlerrm, 200);
    v_dates := '{}';
    v_total := 0;
    v_count := 0;
  end;

  update automation_settings
     set last_run_at = now(), last_run_status = v_status, last_run_dates = v_dates,
         last_run_total_cents = v_total, last_run_count = v_count
   where id = 1;

  return jsonb_build_object('status', v_status, 'dates', to_jsonb(v_dates),
                            'total_cents', v_total, 'count', v_count);
end;
$$;


-- ============================================================
-- 5. ADMIN SWITCH AND "RUN NOW"
-- ============================================================
create or replace function public.admin_set_auto_payouts(p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;
  if p_enabled is null then raise exception 'Choose on or off.'; end if;

  update automation_settings
     set auto_payouts_enabled = p_enabled, updated_at = now(), updated_by = auth.uid()
   where id = 1;

  insert into audit_logs (admin_id, action, target_table, target_id, reason)
  values (auth.uid(), 'set_auto_payouts', 'automation_settings', '1',
          case when p_enabled then 'Automatic payouts on' else 'Automatic payouts paused' end);
end;
$$;

create or replace function public.admin_run_auto_payouts()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;
  return public.auto_run_payouts();
end;
$$;


-- ============================================================
-- 6. PERMISSIONS
-- ============================================================
revoke execute on function public.payouts_run(date, uuid) from public, anon, authenticated;
revoke execute on function public.auto_run_payouts() from public, anon, authenticated;
revoke execute on function public.confirm_payouts(date, uuid) from public, anon;
revoke execute on function public.admin_set_auto_payouts(boolean) from public, anon;
revoke execute on function public.admin_run_auto_payouts() from public, anon;

grant execute on function public.confirm_payouts(date, uuid) to authenticated;
grant execute on function public.admin_set_auto_payouts(boolean) to authenticated;
grant execute on function public.admin_run_auto_payouts() to authenticated;


-- ============================================================
-- 7. SCHEDULE: 05:05 UTC = 06:05 in Cameroon, every day
-- Skipped with a notice where pg_cron is not installed; the admin can still
-- press "Run now" or confirm a date by hand.
-- ============================================================
do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron is not available (%): daily payouts are not scheduled.', sqlerrm;
    return;
  end;

  perform cron.unschedule(jobid) from cron.job where jobname = 'nexis-daily-payouts';
  perform cron.schedule('nexis-daily-payouts', '5 5 * * *', 'select public.auto_run_payouts()');
exception when others then
  raise notice 'Could not schedule daily payouts (%).', sqlerrm;
end $$;

-- ============================================================
-- 0019_referrals.sql
-- ============================================================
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

-- ============================================================
-- 0020_forwarder_pairing.sql
-- ============================================================
-- 0020: "Connect a phone" for the SMS forwarder.
--
-- The owner no longer types the server URL and the long shared secret into the
-- Android app. Admin > Payments creates a one-time pairing code (8 characters,
-- valid 10 minutes, shown once as text and as a QR code); the app sends it to
-- POST /api/sms/pair, which redeems it here and answers with the URL and the
-- secret.
--
--   * Only the SHA-256 of the normalised code is stored, never the code.
--   * One live code per admin: creating a new one ends the previous ones.
--   * Redeeming is service_role only (the API route) and rate-limited per
--     hashed client address: after 10 failed attempts in 10 minutes, every
--     attempt from that address is refused, even with a good code.
--   * Both tables are closed to anon and authenticated; the admin sees the
--     code once, in the RPC's answer, and the paired phone through its
--     heartbeats (sms_device_heartbeats).


-- ============================================================
-- 1. TABLES
-- ============================================================
create table public.forwarder_pairing_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  used_at timestamptz,
  used_by_device text check (used_by_device is null or char_length(used_by_device) between 1 and 128),
  check (expires_at <= created_at + interval '10 minutes')
);

create index forwarder_pairing_codes_open_idx on public.forwarder_pairing_codes (created_by)
  where used_at is null;
create index forwarder_pairing_codes_created_idx on public.forwarder_pairing_codes (created_at);

create table public.forwarder_pairing_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null check (char_length(ip_hash) between 1 and 128),
  attempted_at timestamptz not null default now(),
  ok boolean not null default false
);

create index forwarder_pairing_attempts_ip_idx on public.forwarder_pairing_attempts (ip_hash, attempted_at desc);
create index forwarder_pairing_attempts_time_idx on public.forwarder_pairing_attempts (attempted_at);

-- RLS on and no policy: nobody reads or writes these through the Data API.
alter table public.forwarder_pairing_codes enable row level security;
alter table public.forwarder_pairing_attempts enable row level security;

revoke all on public.forwarder_pairing_codes from public, anon, authenticated;
revoke all on public.forwarder_pairing_attempts from public, anon, authenticated;
grant select, insert, update, delete on public.forwarder_pairing_codes to service_role;
grant select, insert, update, delete on public.forwarder_pairing_attempts to service_role;


-- ============================================================
-- 2. INTERNAL HELPERS
-- ============================================================

-- ' k7p2-9xqm ' -> 'K7P29XQM': upper case, spaces and dashes removed.
create or replace function public.forwarder_pairing_normalize(p_code text)
returns text
language sql
immutable
set search_path = public
as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[[:space:]-]', '', 'g'));
$$;

-- What is stored: lowercase hex SHA-256 of the normalised code.
create or replace function public.forwarder_pairing_hash(p_code text)
returns text
language sql
immutable
set search_path = public
as $$
  select encode(sha256(convert_to(public.forwarder_pairing_normalize(p_code), 'UTF8')), 'hex');
$$;

-- 8 characters from 31 that cannot be misread: no 0/O, no 1/I/L.
-- Cryptographic randomness (pgcrypto); bytes 248-255 are dropped so that every
-- character is equally likely (248 = 8 x 31).
create or replace function public.forwarder_pairing_new_code()
returns text
language plpgsql
volatile
set search_path = public, extensions
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text := '';
  v_bytes bytea;
  v_byte integer;
  i integer;
begin
  while length(v_code) < 8 loop
    v_bytes := gen_random_bytes(16);
    for i in 0..15 loop
      v_byte := get_byte(v_bytes, i);
      if v_byte < 248 and length(v_code) < 8 then
        v_code := v_code || substr(v_alphabet, 1 + (v_byte % 31), 1);
      end if;
    end loop;
  end loop;
  return v_code;
end;
$$;


-- ============================================================
-- 3. ADMIN: CREATE A CODE
-- Returns {code, expires_at}. The code exists nowhere else afterwards.
-- ============================================================
create or replace function public.admin_create_forwarder_pairing_code()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_admin uuid := auth.uid();
  v_code text;
  v_id uuid;
  v_expires timestamptz;
  v_ended integer;
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  -- One live code per admin: a code still shown on another screen stops working.
  update forwarder_pairing_codes
     set expires_at = now()
   where created_by = v_admin
     and used_at is null
     and expires_at > now();
  get diagnostics v_ended = row_count;

  -- A code is worthless after 10 minutes; keep 90 days of them for the record.
  delete from forwarder_pairing_codes where created_at < now() - interval '90 days';

  loop
    v_code := public.forwarder_pairing_new_code();
    begin
      insert into forwarder_pairing_codes (code_hash, created_by)
      values (public.forwarder_pairing_hash(v_code), v_admin)
      returning id, expires_at into v_id, v_expires;
      exit;
    exception when unique_violation then
      -- Same hash as a code of the last 90 days (1 in 31^8): draw again.
      null;
    end;
  end loop;

  insert into audit_logs (admin_id, action, target_table, target_id, reason)
  values (v_admin, 'create_forwarder_pairing_code', 'forwarder_pairing_codes', v_id::text,
          'Phone pairing code created, valid 10 minutes'
            || case when v_ended > 0 then '; previous unused code ended' else '' end);

  return jsonb_build_object('code', v_code, 'expires_at', v_expires);
end;
$$;


-- ============================================================
-- 4. SERVICE ROLE: REDEEM A CODE (POST /api/sms/pair)
-- Returns {ok: true} or {ok: false, error: 'rate_limited' | 'invalid_code' |
-- 'expired' | 'used'}. Every call is recorded in forwarder_pairing_attempts.
-- p_ip_hash is the route's peppered hash of the client address, never an IP.
-- ============================================================
create or replace function public.forwarder_redeem_pairing_code(
  p_code text,
  p_device_id text,
  p_ip_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_ip text := coalesce(nullif(left(trim(coalesce(p_ip_hash, '')), 128), ''), 'unknown');
  v_device text := nullif(left(trim(coalesce(p_device_id, '')), 128), '');
  v_code text := left(public.forwarder_pairing_normalize(p_code), 64);
  v_failed integer;
  v_row forwarder_pairing_codes%rowtype;
  v_error text;
begin
  if v_device is null then raise exception 'Missing device id.'; end if;

  -- One attempt at a time per address, so parallel guesses cannot all slip
  -- under the limit.
  perform pg_advisory_xact_lock(hashtext('nexis.forwarder_pairing:' || v_ip));

  delete from forwarder_pairing_attempts where attempted_at < now() - interval '1 day';

  select count(*) into v_failed
    from forwarder_pairing_attempts
   where ip_hash = v_ip
     and not ok
     and attempted_at > now() - interval '10 minutes';

  if v_failed >= 10 then
    v_error := 'rate_limited';
  elsif v_code = '' then
    v_error := 'invalid_code';
  else
    select * into v_row
      from forwarder_pairing_codes
     where code_hash = public.forwarder_pairing_hash(v_code)
     for update;

    if not found then
      v_error := 'invalid_code';
    elsif v_row.used_at is not null then
      v_error := 'used';
    elsif v_row.expires_at <= now() then
      v_error := 'expired';
    else
      update forwarder_pairing_codes
         set used_at = now(), used_by_device = v_device
       where id = v_row.id;

      insert into audit_logs (admin_id, action, target_table, target_id, reason, after_data)
      values (null, 'forwarder_paired', 'forwarder_pairing_codes', v_row.id::text,
              'SMS forwarder phone paired with a pairing code',
              jsonb_build_object('device_id', v_device, 'code_created_by', v_row.created_by));
    end if;
  end if;

  insert into forwarder_pairing_attempts (ip_hash, ok) values (v_ip, v_error is null);

  if v_error is null then
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', v_error);
end;
$$;


-- ============================================================
-- 5. PERMISSIONS
-- ============================================================
revoke execute on function public.forwarder_pairing_normalize(text) from public, anon, authenticated;
revoke execute on function public.forwarder_pairing_hash(text) from public, anon, authenticated;
revoke execute on function public.forwarder_pairing_new_code() from public, anon, authenticated;
revoke execute on function public.forwarder_redeem_pairing_code(text, text, text) from public, anon, authenticated;
revoke execute on function public.admin_create_forwarder_pairing_code() from public, anon;

grant execute on function public.forwarder_redeem_pairing_code(text, text, text) to service_role;
grant execute on function public.admin_create_forwarder_pairing_code() to authenticated;

-- ============================================================
-- 0021_casino_cashback.sql
-- ============================================================
-- 0021: daily casino cashback, and the owner's bet range (100 to 50 000 FCFA).
--
-- The admin sets the share of the day's casino profit the house keeps; the rest
-- is paid back the next morning to the players who lost money that day, in
-- proportion to what each of them lost.
--
-- The house can never end a day in the red because of cashback:
--   * the pool is a share of the day's profit, and is zero on a losing day;
--   * the pool is never larger than the profit, and the profit is never larger
--     than the sum of the losing players' net losses, so each share is smaller
--     than the loss it rewards.
-- A date is paid once: casino_cashback_runs.run_date is the primary key, and the
-- insert that claims it happens inside an advisory lock.

-- Cashback is a new kind of ledger entry.
alter table public.ledger_entries drop constraint if exists ledger_entries_entry_type_check;
alter table public.ledger_entries add constraint ledger_entries_entry_type_check check (entry_type in (
  'deposit', 'withdrawal', 'withdrawal_fee', 'withdrawal_refund', 'machine_purchase', 'machine_payout', 'machine_capital_return',
  'video_reward', 'task_reward', 'casino_stake', 'casino_win', 'promo_bonus', 'admin_adjustment',
  'referral_reward', 'casino_cashback'
));


-- ============================================================
-- 1. SETTINGS
-- house_keeps_bps = the share of the day's profit the house keeps.
-- 10000 (100 %) is the default: no cashback until the admin lowers it.
-- ============================================================
create table if not exists public.casino_cashback_settings (
  id integer primary key default 1 check (id = 1),
  house_keeps_bps integer not null default 10000 check (house_keeps_bps between 0 and 10000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);

insert into public.casino_cashback_settings (id) values (1) on conflict (id) do nothing;

alter table public.casino_cashback_settings enable row level security;

grant select on public.casino_cashback_settings to authenticated;
grant select, insert, update, delete on public.casino_cashback_settings to service_role;

drop policy if exists casino_cashback_settings_admin_select on public.casino_cashback_settings;
create policy casino_cashback_settings_admin_select on public.casino_cashback_settings for select to authenticated
  using (public.is_admin());


-- ============================================================
-- 2. ONE ROW PER DAY PAID
-- Also the record of what the house kept, for the admin page and the audit.
-- ============================================================
create table if not exists public.casino_cashback_runs (
  run_date date primary key,
  house_keeps_bps integer not null,
  house_profit_cents bigint not null default 0,
  cashback_cents bigint not null default 0,
  player_count integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.casino_cashback_runs enable row level security;

grant select on public.casino_cashback_runs to authenticated;
grant select, insert, update, delete on public.casino_cashback_runs to service_role;

drop policy if exists casino_cashback_runs_admin_select on public.casino_cashback_runs;
create policy casino_cashback_runs_admin_select on public.casino_cashback_runs for select to authenticated
  using (public.is_admin());


-- ============================================================
-- 3. PAY ONE DAY (internal)
-- Returns null when the date was already paid.
--
-- A Mines round that is still open has its stake recorded and no payout yet, so
-- counting it would overstate both the profit and the player's loss: those
-- rounds are left for the day they are cashed out or lost.
-- ============================================================
create or replace function public.casino_cashback_run(p_date date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_keeps integer;
  v_profit bigint;
  v_pool bigint;
  v_losses bigint;
  v_row record;
  v_share bigint;
  v_balance bigint;
  v_new_balance bigint;
  v_paid bigint := 0;
  v_count integer := 0;
begin
  if p_date is null then raise exception 'Choose a date.'; end if;

  -- One cashback run at a time (the morning job and an admin "run now").
  perform pg_advisory_xact_lock(hashtext('nexis.casino_cashback'));

  select house_keeps_bps into v_keeps from casino_cashback_settings where id = 1;
  v_keeps := coalesce(v_keeps, 10000);

  -- The day is Cameroon's, not UTC's.
  select coalesce(sum(stake_cents - payout_cents), 0)
    into v_profit
    from casino_rounds
   where (created_at at time zone 'Africa/Douala')::date = p_date
     and coalesce(result->>'status', 'done') <> 'active';

  v_pool := floor(greatest(v_profit, 0)::numeric * (10000 - v_keeps) / 10000);

  insert into casino_cashback_runs (run_date, house_keeps_bps, house_profit_cents)
  values (p_date, v_keeps, v_profit)
  on conflict (run_date) do nothing;

  if not found then
    return null;
  end if;

  if v_pool > 0 then
    -- Everything the players who ended the day down lost between them. The
    -- profit can never exceed it, because the winners only reduce the profit.
    select coalesce(sum(loss_cents), 0) into v_losses from (
      select sum(stake_cents - payout_cents) as loss_cents
        from casino_rounds
       where (created_at at time zone 'Africa/Douala')::date = p_date
         and coalesce(result->>'status', 'done') <> 'active'
       group by user_id
      having sum(stake_cents - payout_cents) > 0
    ) losers;

    if v_losses > 0 then
      for v_row in
        select user_id, sum(stake_cents - payout_cents) as loss_cents
          from casino_rounds
         where (created_at at time zone 'Africa/Douala')::date = p_date
           and coalesce(result->>'status', 'done') <> 'active'
         group by user_id
        having sum(stake_cents - payout_cents) > 0
         order by user_id
      loop
        -- Rounded down, so the shares together never exceed the pool.
        v_share := floor(v_pool::numeric * v_row.loss_cents / v_losses);
        continue when v_share <= 0;

        select balance_cents into v_balance from wallets where user_id = v_row.user_id for update;

        v_new_balance := v_balance + v_share;
        update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = v_row.user_id;

        insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
        values (v_row.user_id, v_share, v_new_balance, 'casino_cashback', 'casino_cashback_runs', p_date::text);

        v_paid := v_paid + v_share;
        v_count := v_count + 1;
      end loop;
    end if;
  end if;

  update casino_cashback_runs
     set cashback_cents = v_paid, player_count = v_count
   where run_date = p_date;

  if v_paid > 0 then
    insert into audit_logs (admin_id, action, target_table, target_id, reason, after_data)
    values (null, 'casino_cashback', 'casino_cashback_runs', p_date::text,
            'Cashback for ' || p_date || ': ' || v_paid || ' cents to ' || v_count || ' players',
            jsonb_build_object('house_keeps_bps', v_keeps, 'house_profit_cents', v_profit,
                               'cashback_cents', v_paid, 'player_count', v_count));
  end if;

  return jsonb_build_object('run_date', p_date, 'house_profit_cents', v_profit,
                            'cashback_cents', v_paid, 'player_count', v_count);
end;
$$;


-- ============================================================
-- 4. THE MORNING RUN
-- Pays yesterday (Cameroon), and catches up to 6 missed days, oldest first. A
-- day is only ever paid after it has ended, so every round of that day counts.
-- ============================================================
create or replace function public.casino_cashback_auto()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yesterday date := (now() at time zone 'Africa/Douala')::date - 1;
  v_from date;
  v_day date;
  v_res jsonb;
  v_dates date[] := '{}';
  v_total bigint := 0;
  v_count integer := 0;
begin
  select greatest(v_yesterday - 6, coalesce(max(run_date) + 1, v_yesterday))
    into v_from
    from casino_cashback_runs
   where run_date <= v_yesterday;

  v_day := v_from;
  while v_day <= v_yesterday loop
    v_res := public.casino_cashback_run(v_day);
    if v_res is not null then
      v_dates := v_dates || v_day;
      v_total := v_total + (v_res->>'cashback_cents')::bigint;
      v_count := v_count + (v_res->>'player_count')::integer;
    end if;
    v_day := v_day + 1;
  end loop;

  return jsonb_build_object('dates', to_jsonb(v_dates), 'cashback_cents', v_total, 'player_count', v_count);
end;
$$;


-- ============================================================
-- 5. ADMIN
-- ============================================================
create or replace function public.admin_set_casino_cashback(p_house_keeps_bps integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;
  if p_house_keeps_bps is null or p_house_keeps_bps < 0 or p_house_keeps_bps > 10000 then
    raise exception 'The house share must be between 0 and 100 percent.';
  end if;

  update casino_cashback_settings
     set house_keeps_bps = p_house_keeps_bps, updated_at = now(), updated_by = auth.uid()
   where id = 1;

  insert into audit_logs (admin_id, action, target_table, target_id, reason, after_data)
  values (auth.uid(), 'set_casino_cashback', 'casino_cashback_settings', '1',
          'House keeps ' || (p_house_keeps_bps / 100.0) || '% of the daily casino profit',
          jsonb_build_object('house_keeps_bps', p_house_keeps_bps));
end;
$$;

create or replace function public.admin_run_casino_cashback()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;
  return public.casino_cashback_auto();
end;
$$;


-- ============================================================
-- 6. PERMISSIONS
-- ============================================================
revoke execute on function public.casino_cashback_run(date) from public, anon, authenticated;
revoke execute on function public.casino_cashback_auto() from public, anon, authenticated;
revoke execute on function public.admin_set_casino_cashback(integer) from public, anon;
revoke execute on function public.admin_run_casino_cashback() from public, anon;

grant execute on function public.admin_set_casino_cashback(integer) to authenticated;
grant execute on function public.admin_run_casino_cashback() to authenticated;


-- ============================================================
-- 7. THE OWNER'S BET RANGE: 100 to 50 000 FCFA on every game
-- The admin can still change either, per game, in Admin -> Casino.
-- ============================================================
update public.casino_games set min_bet_cents = 10000, max_bet_cents = 5000000;

-- The wheel's top segment pays 10x, so a cap below 10 x the maximum bet would
-- quietly lower its return to player. Lift it with the new maximum.
update public.casino_games
   set max_win_cents = 50000000
 where slug = 'wheel' and max_win_cents is not null and max_win_cents < 50000000;


-- ============================================================
-- 8. SCHEDULE: 05:20 UTC = 06:20 in Cameroon, every day
-- After the payout job (05:05), and after midnight in Cameroon, so the day it
-- pays is complete. Skipped with a notice where pg_cron is not installed.
-- ============================================================
do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron is not available (%): daily cashback is not scheduled.', sqlerrm;
    return;
  end;

  perform cron.unschedule(jobid) from cron.job where jobname = 'nexis-casino-cashback';
  perform cron.schedule('nexis-casino-cashback', '20 5 * * *', 'select public.casino_cashback_auto()');
exception when others then
  raise notice 'Could not schedule daily cashback (%).', sqlerrm;
end $$;

