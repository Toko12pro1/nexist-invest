-- Nexis Invest — complete database setup
-- Run this entire file once in the Supabase SQL Editor (on an empty project), then click RUN.
-- Combines migrations 0001 (schema), 0002 (core RPCs), 0003 (casino RPCs).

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
    'deposit', 'withdrawal', 'withdrawal_fee', 'withdrawal_refund', 'machine_purchase', 'machine_payout',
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

create table public.deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  method text not null,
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

  select count(*) into v_owned_count
    from user_machines
   where user_id = p_user_id and machine_id = p_machine_id and status = 'active';
  if v_owned_count >= v_machine.max_per_user then
    raise exception 'You already own the maximum number of this machine.';
  end if;

  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  if v_balance < v_machine.price_cents then
    raise exception 'Insufficient balance.';
  end if;

  v_new_balance := v_balance - v_machine.price_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into user_machines (user_id, machine_id, price_paid_cents, rate_bps, period_days, next_payout_at)
  values (p_user_id, p_machine_id, v_machine.price_cents, v_machine.rate_bps, v_machine.period_days,
          now() + make_interval(days => v_machine.period_days));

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
  p_promo_code text default null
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
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  if not exists (select 1 from feature_flags where key = 'withdrawals_enabled' and enabled) then
    raise exception 'Withdrawals are currently disabled.';
  end if;

  select * into v_rules from withdrawal_rules where id = 1;
  select * into v_profile from profiles where id = p_user_id;
  if v_profile.frozen then raise exception 'Your account is frozen.'; end if;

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

  insert into withdrawals (user_id, amount_cents, fee_cents, net_cents, promo_id)
  values (p_user_id, p_amount_cents, v_fee, p_amount_cents - v_fee, v_promo_id)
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

  if exists (select 1 from video_views where user_id = p_user_id and video_id = p_video_id and rewarded) then
    raise exception 'Already claimed.';
  end if;

  insert into video_views (user_id, video_id, completed_at, rewarded)
  values (p_user_id, p_video_id, now(), true)
  on conflict (user_id, video_id) do update set completed_at = now(), rewarded = true;

  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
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

  if exists (select 1 from task_completions where user_id = p_user_id and task_id = p_task_id) then
    raise exception 'Already completed.';
  end if;

  insert into task_completions (user_id, task_id) values (p_user_id, p_task_id);

  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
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
-- ============================================================
create or replace function public.preview_payouts(p_date date)
returns table (
  user_id uuid,
  email text,
  machine_name text,
  machine_id uuid,
  user_machine_id uuid,
  amount_cents bigint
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
  v_payout_amount bigint;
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
    v_payout_amount := floor(v_row.price_paid_cents::numeric * v_row.rate_bps / 10000);
    continue when v_payout_amount <= 0;

    select balance_cents into v_balance from wallets where user_id = v_row.user_id for update;
    v_new_balance := v_balance + v_payout_amount;
    update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = v_row.user_id;

    insert into payouts (batch_id, user_machine_id, user_id, payout_date, amount_cents)
    values (v_batch_id, v_row.id, v_row.user_id, p_date, v_payout_amount);

    insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
    values (v_row.user_id, v_payout_amount, v_new_balance, 'machine_payout', 'user_machines', v_row.id::text);

    update user_machines
       set next_payout_at = next_payout_at + make_interval(days => v_row.period_days)
     where id = v_row.id;

    v_total := v_total + v_payout_amount;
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
revoke execute on function public.request_withdrawal(uuid, bigint, bigint, text) from public, anon;
revoke execute on function public.review_withdrawal(uuid, text) from public, anon;
revoke execute on function public.play_dice(uuid, uuid, bigint, text, integer, boolean) from public, anon;
revoke execute on function public.claim_video_reward(uuid, uuid) from public, anon;
revoke execute on function public.complete_task(uuid, uuid) from public, anon;
revoke execute on function public.admin_adjust_balance(uuid, bigint, text) from public, anon;
revoke execute on function public.preview_payouts(date) from public, anon;
revoke execute on function public.confirm_payouts(date, uuid) from public, anon;

grant execute on function public.buy_machine(uuid, uuid, bigint, integer, integer, timestamptz) to authenticated;
grant execute on function public.approve_deposit(uuid, uuid) to authenticated;
grant execute on function public.request_withdrawal(uuid, bigint, bigint, text) to authenticated;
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
