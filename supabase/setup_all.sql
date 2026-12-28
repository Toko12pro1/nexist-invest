-- Nexis Invest — complete database setup
-- Run this entire file once in the Supabase SQL Editor (on an empty project), then click RUN.
-- Then run seed_admin.sql (kept locally, not in git) to create the owner's admin account.
-- Combines migrations 0001 (schema), 0002 (core RPCs), 0003 (casino RPCs),
-- 0004 (Mobile Money SMS payments + deposit requests), 0005 (responsible gambling limits),
-- 0006 (tap-to-pay USSD codes), 0007 (machine categories + admin delete),
-- 0008 (site settings), 0009 (Data API grants), 0010 (countries + per-country payment methods),
-- 0011 (withdrawals per country), 0012 (payment security), 0013 (video watch time + daily caps), 0014 (casino seed commitment + money wheel).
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
