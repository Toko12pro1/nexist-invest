-- Nexis Invest — complete database setup
-- Run this entire file once in the Supabase SQL Editor, then click RUN.
-- Combines migrations 0001 (schema), 0002 (core RPCs), 0003 (casino RPCs).

-- ============================================================
-- 0001_init.sql
-- ============================================================
-- Nexis Invest core schema. Money is stored as integer cents (bigint).
-- Money tables are read-only for users; all writes go through security-definer
-- functions added in later migrations.

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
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
    'deposit', 'withdrawal', 'withdrawal_fee', 'machine_purchase', 'machine_payout',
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
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), new.raw_user_meta_data->>'full_name');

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

create policy casino_rounds_select on public.casino_rounds for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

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
-- Every money-moving function uses a single transaction with SELECT ... FOR UPDATE
-- on the wallet row to prevent concurrent overdraw.

-- ============================================================
-- BUY MACHINE
-- Deducts the price from the user's wallet, creates a user_machine,
-- and writes a ledger entry — all in one transaction.
-- ============================================================
create or replace function public.buy_machine(
  p_user_id uuid,
  p_machine_id uuid,
  p_price bigint,
  p_rate_bps integer,
  p_period_days integer,
  p_next_payout_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance bigint;
  v_new_balance bigint;
  v_machine_active boolean;
  v_owned_count integer;
  v_max_per_user integer;
begin
  -- Verify machine is active and get its limit
  select active, max_per_user into v_machine_active, v_max_per_user
    from machines where id = p_machine_id;
  if not found or not v_machine_active then
    raise exception 'Machine not available.';
  end if;

  -- Check ownership cap
  select count(*) into v_owned_count
    from user_machines
   where user_id = p_user_id and machine_id = p_machine_id and status = 'active';
  if v_owned_count >= v_max_per_user then
    raise exception 'You already own the maximum number of this machine.';
  end if;

  -- Lock wallet row
  select balance_cents into v_balance
    from wallets where user_id = p_user_id for update;
  if v_balance < p_price then
    raise exception 'Insufficient balance.';
  end if;

  v_new_balance := v_balance - p_price;

  update wallets set balance_cents = v_new_balance, updated_at = now()
   where user_id = p_user_id;

  insert into user_machines (user_id, machine_id, price_paid_cents, rate_bps, period_days, next_payout_at)
  values (p_user_id, p_machine_id, p_price, p_rate_bps, p_period_days, p_next_payout_at);

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, -p_price, v_new_balance, 'machine_purchase', 'machines', p_machine_id::text);
end;
$$;


-- ============================================================
-- APPROVE DEPOSIT
-- Marks a deposit as approved, credits the user's wallet, and
-- writes a ledger entry.
-- ============================================================
create or replace function public.approve_deposit(
  p_deposit_id uuid,
  p_admin_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deposit record;
  v_balance bigint;
  v_new_balance bigint;
begin
  select * into v_deposit from deposits where id = p_deposit_id for update;
  if not found then raise exception 'Deposit not found.'; end if;
  if v_deposit.status <> 'pending' then raise exception 'Deposit already reviewed.'; end if;

  -- Credit the user
  select balance_cents into v_balance
    from wallets where user_id = v_deposit.user_id for update;

  v_new_balance := v_balance + v_deposit.amount_cents;

  update wallets set balance_cents = v_new_balance, updated_at = now()
   where user_id = v_deposit.user_id;

  update deposits set status = 'approved', reviewed_by = p_admin_id, reviewed_at = now()
   where id = p_deposit_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (v_deposit.user_id, v_deposit.amount_cents, v_new_balance, 'deposit', 'deposits', p_deposit_id::text);

  insert into audit_logs (admin_id, action, target_table, target_id, reason)
  values (p_admin_id, 'approve_deposit', 'deposits', p_deposit_id::text, 'Approved deposit of ' || v_deposit.amount_cents || ' cents');
end;
$$;


-- ============================================================
-- REQUEST WITHDRAWAL
-- Validates against withdrawal rules, deducts amount from wallet,
-- optionally applies a promo code fee waiver, and writes ledger entries.
-- ============================================================
create or replace function public.request_withdrawal(
  p_user_id uuid,
  p_amount_cents bigint,
  p_fee_cents bigint,
  p_promo_code text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance bigint;
  v_new_balance bigint;
  v_net_cents bigint;
  v_promo record;
  v_actual_fee bigint;
  v_rules record;
  v_profile record;
  v_withdrawal_id uuid;
  v_promo_id uuid := null;
begin
  -- Load rules
  select * into v_rules from withdrawal_rules where id = 1;

  -- Check feature flag
  if not exists (select 1 from feature_flags where key = 'withdrawals_enabled' and enabled) then
    raise exception 'Withdrawals are currently disabled.';
  end if;

  -- Check user is not frozen
  select * into v_profile from profiles where id = p_user_id;
  if v_profile.frozen then raise exception 'Your account is frozen.'; end if;

  -- Validate amount
  if p_amount_cents < v_rules.min_cents then raise exception 'Below minimum withdrawal.'; end if;
  if p_amount_cents > v_rules.max_cents then raise exception 'Above maximum withdrawal.'; end if;

  -- KYC check
  if p_amount_cents >= v_rules.kyc_threshold_cents and v_rules.kyc_threshold_cents > 0 then
    if v_profile.kyc_status <> 'verified' then
      raise exception 'KYC verification required for this amount.';
    end if;
  end if;

  v_actual_fee := p_fee_cents;

  -- Apply promo code if provided
  if p_promo_code is not null and p_promo_code <> '' then
    select * into v_promo from promo_codes
     where code = p_promo_code and active and (expires_at is null or expires_at > now())
       and (max_uses is null or uses < max_uses);

    if found then
      -- Check one-per-user
      if not exists (select 1 from promo_redemptions where promo_id = v_promo.id and user_id = p_user_id) then
        if v_promo.kind = 'fee_waiver' then
          v_actual_fee := greatest(0, v_actual_fee - (v_actual_fee * v_promo.waiver_bps / 10000));
        end if;
        v_promo_id := v_promo.id;

        insert into promo_redemptions (promo_id, user_id) values (v_promo.id, p_user_id);
        update promo_codes set uses = uses + 1 where id = v_promo.id;
      end if;
    end if;
  end if;

  v_net_cents := p_amount_cents - v_actual_fee;
  if v_net_cents < 0 then v_net_cents := 0; end if;

  -- Lock wallet
  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  if v_balance < p_amount_cents then raise exception 'Insufficient balance.'; end if;

  v_new_balance := v_balance - p_amount_cents;

  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into withdrawals (user_id, amount_cents, fee_cents, net_cents, promo_id)
  values (p_user_id, p_amount_cents, v_actual_fee, v_net_cents, v_promo_id)
  returning id into v_withdrawal_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, -p_amount_cents, v_new_balance, 'withdrawal', 'withdrawals', v_withdrawal_id::text);

  if v_actual_fee > 0 then
    insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
    values (p_user_id, 0, v_new_balance, 'withdrawal_fee', 'withdrawals', v_withdrawal_id::text);
  end if;
end;
$$;


-- ============================================================
-- PLAY DICE (provably fair)
-- Server generates a seed, commits its hash, combines with client
-- seed + nonce to produce a verifiable roll. Deducts stake, pays
-- out winnings. All in one transaction.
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
set search_path = public
as $$
declare
  v_game record;
  v_balance bigint;
  v_new_balance bigint;
  v_server_seed text;
  v_server_seed_hash text;
  v_nonce integer;
  v_combined text;
  v_hash text;
  v_roll integer;
  v_won boolean;
  v_win_chance numeric;
  v_multiplier numeric;
  v_payout bigint := 0;
  v_house_edge_factor numeric;
  v_round_id uuid;
  v_profile record;
begin
  -- Check feature flags
  if not exists (select 1 from feature_flags where key = 'casino_enabled' and enabled) then
    raise exception 'Casino is currently disabled.';
  end if;

  -- Check user
  select * into v_profile from profiles where id = p_user_id;
  if v_profile.frozen then raise exception 'Account frozen.'; end if;
  if v_profile.casino_self_excluded_until is not null and v_profile.casino_self_excluded_until > now() then
    raise exception 'You are self-excluded until ' || v_profile.casino_self_excluded_until::text;
  end if;

  -- Load game config
  select * into v_game from casino_games where id = p_game_id and enabled;
  if not found then raise exception 'Game not available.'; end if;

  if p_stake_cents < v_game.min_bet_cents then raise exception 'Below minimum bet.'; end if;
  if p_stake_cents > v_game.max_bet_cents then raise exception 'Above maximum bet.'; end if;

  -- Generate provably fair seeds
  v_server_seed := gen_random_uuid()::text || gen_random_uuid()::text;
  v_server_seed_hash := encode(sha256(v_server_seed::bytea), 'hex');

  -- Get nonce (round count for this user+game)
  select coalesce(max(nonce), -1) + 1 into v_nonce
    from casino_rounds where user_id = p_user_id and game_id = p_game_id;

  -- Generate roll: HMAC-SHA256(server_seed, client_seed:nonce) -> first 4 bytes -> mod 100 + 1
  v_combined := p_client_seed || ':' || v_nonce::text;
  v_hash := encode(
    hmac(v_combined::bytea, v_server_seed::bytea, 'sha256'),
    'hex'
  );
  v_roll := (('x' || substring(v_hash from 1 for 8))::bit(32)::integer % 100) + 1;
  if v_roll < 1 then v_roll := v_roll + 100; end if;

  -- Determine win
  if p_bet_over then
    v_won := v_roll > p_target;
    v_win_chance := 100.0 - p_target;
  else
    v_won := v_roll < p_target;
    v_win_chance := p_target::numeric;
  end if;

  v_house_edge_factor := (10000.0 - v_game.house_edge_bps) / 10000.0;

  if v_win_chance > 0 then
    v_multiplier := (100.0 / v_win_chance) * v_house_edge_factor;
  else
    v_multiplier := 0;
  end if;

  if v_won then
    v_payout := floor(p_stake_cents::numeric * v_multiplier);
  end if;

  -- Lock wallet and process
  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  if v_balance < p_stake_cents then raise exception 'Insufficient balance.'; end if;

  v_new_balance := v_balance - p_stake_cents;

  -- Deduct stake
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into casino_rounds (user_id, game_id, stake_cents, payout_cents, server_seed_hash, server_seed, client_seed, nonce, result)
  values (p_user_id, p_game_id, p_stake_cents, v_payout, v_server_seed_hash, v_server_seed, p_client_seed, v_nonce,
    jsonb_build_object('roll', v_roll, 'target', p_target, 'bet_over', p_bet_over, 'won', v_won, 'multiplier', round(v_multiplier, 4)))
  returning id into v_round_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, -p_stake_cents, v_new_balance, 'casino_stake', 'casino_rounds', v_round_id::text);

  -- Pay winnings
  if v_payout > 0 then
    v_new_balance := v_new_balance + v_payout;
    update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

    insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
    values (p_user_id, v_payout, v_new_balance, 'casino_win', 'casino_rounds', v_round_id::text);
  end if;

  return jsonb_build_object(
    'round_id', v_round_id,
    'roll', v_roll,
    'won', v_won,
    'payout', v_payout,
    'server_seed_hash', v_server_seed_hash
  );
end;
$$;


-- ============================================================
-- CLAIM VIDEO REWARD
-- Marks a video as watched and rewards the user (once per video).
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
  v_view_id uuid;
begin
  select * into v_video from videos where id = p_video_id and active;
  if not found then raise exception 'Video not available.'; end if;

  -- Check if already rewarded
  if exists (select 1 from video_views where user_id = p_user_id and video_id = p_video_id and rewarded) then
    raise exception 'Already claimed.';
  end if;

  -- Upsert the view record
  insert into video_views (user_id, video_id, completed_at, rewarded)
  values (p_user_id, p_video_id, now(), true)
  on conflict (user_id, video_id) do update set completed_at = now(), rewarded = true;

  -- Credit wallet
  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  v_new_balance := v_balance + v_video.reward_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, v_video.reward_cents, v_new_balance, 'video_reward', 'videos', p_video_id::text);
end;
$$;


-- ============================================================
-- COMPLETE TASK
-- Marks a task as completed and rewards the user (once per task).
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
-- ADMIN ADJUST BALANCE
-- Admin credits or debits a user's wallet with a mandatory reason.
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
  v_balance bigint;
  v_new_balance bigint;
  v_admin_id uuid;
begin
  v_admin_id := auth.uid();
  if not public.is_admin() then raise exception 'Not authorized.'; end if;
  if p_reason is null or trim(p_reason) = '' then raise exception 'Reason is required.'; end if;

  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  if not found then raise exception 'User not found.'; end if;

  v_new_balance := v_balance + p_amount_cents;
  if v_new_balance < 0 then raise exception 'Resulting balance would be negative.'; end if;

  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, p_amount_cents, v_new_balance, 'admin_adjustment', 'profiles', p_user_id::text);

  insert into audit_logs (admin_id, action, target_table, target_id, reason, before_data, after_data)
  values (v_admin_id, 'adjust_balance', 'wallets', p_user_id::text, p_reason,
    jsonb_build_object('balance_cents', v_balance),
    jsonb_build_object('balance_cents', v_new_balance));
end;
$$;


-- ============================================================
-- PREVIEW PAYOUTS
-- Returns a list of payouts due on a given date without committing anything.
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
      p.email,
      m.name as machine_name,
      um.machine_id,
      um.id as user_machine_id,
      floor(um.price_paid_cents::numeric * um.rate_bps / 10000)::bigint as amount_cents
    from user_machines um
    join profiles p on p.id = um.user_id
    join machines m on m.id = um.machine_id
    where um.status = 'active'
      and um.next_payout_at::date <= p_date
      and not exists (
        select 1 from payouts po
        where po.user_machine_id = um.id and po.payout_date = p_date
      );
end;
$$;


-- ============================================================
-- CONFIRM PAYOUTS
-- Creates a payout batch, writes individual payouts, credits each
-- user's wallet, advances the next_payout_at date.
-- ============================================================
create or replace function public.confirm_payouts(
  p_date date,
  p_admin_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_batch_id uuid;
  v_total bigint := 0;
  v_row record;
  v_balance bigint;
  v_new_balance bigint;
  v_payout_amount bigint;
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  -- Prevent duplicate batches
  if exists (select 1 from payout_batches where payout_date = p_date and status = 'confirmed') then
    raise exception 'Payouts for this date have already been confirmed.';
  end if;

  -- Create batch
  insert into payout_batches (payout_date, status, created_by)
  values (p_date, 'confirmed', p_admin_id)
  returning id into v_batch_id;

  -- Process each due machine
  for v_row in
    select um.*
    from user_machines um
    where um.status = 'active'
      and um.next_payout_at::date <= p_date
      and not exists (
        select 1 from payouts po
        where po.user_machine_id = um.id and po.payout_date = p_date
      )
    for update
  loop
    v_payout_amount := floor(v_row.price_paid_cents::numeric * v_row.rate_bps / 10000);

    -- Credit user wallet
    select balance_cents into v_balance from wallets where user_id = v_row.user_id for update;
    v_new_balance := v_balance + v_payout_amount;
    update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = v_row.user_id;

    -- Write payout record (idempotent via unique constraint)
    insert into payouts (batch_id, user_machine_id, user_id, payout_date, amount_cents)
    values (v_batch_id, v_row.id, v_row.user_id, p_date, v_payout_amount);

    -- Write ledger entry
    insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
    values (v_row.user_id, v_payout_amount, v_new_balance, 'machine_payout', 'user_machines', v_row.id::text);

    -- Advance next payout date
    update user_machines set next_payout_at = next_payout_at + (v_row.period_days || ' days')::interval
     where id = v_row.id;

    v_total := v_total + v_payout_amount;
  end loop;

  -- Update batch total
  update payout_batches set total_cents = v_total where id = v_batch_id;

  insert into audit_logs (admin_id, action, target_table, target_id, reason)
  values (p_admin_id, 'confirm_payouts', 'payout_batches', v_batch_id::text,
    'Confirmed payouts for ' || p_date::text || ', total: ' || v_total || ' cents');
end;
$$;


-- ============================================================
-- Grant execute to authenticated users (Supabase convention)
-- ============================================================
grant execute on function public.buy_machine to authenticated;
grant execute on function public.approve_deposit to authenticated;
grant execute on function public.request_withdrawal to authenticated;
grant execute on function public.play_dice to authenticated;
grant execute on function public.claim_video_reward to authenticated;
grant execute on function public.complete_task to authenticated;
grant execute on function public.admin_adjust_balance to authenticated;
grant execute on function public.preview_payouts to authenticated;
grant execute on function public.confirm_payouts to authenticated;

-- ============================================================
-- 0003_casino_extra_games.sql
-- ============================================================
-- RPC functions for Coin Flip, Mines (3 functions), and Roulette.
-- Same pattern as play_dice: provably fair, ledger entries, wallet locking.


-- ============================================================
-- PLAY COINFLIP (provably fair)
-- Simple heads/tails. ~1.96x payout (50% chance minus house edge).
-- ============================================================
create or replace function public.play_coinflip(
  p_user_id uuid,
  p_game_id uuid,
  p_stake_cents bigint,
  p_client_seed text,
  p_choice text  -- 'heads' or 'tails'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game record;
  v_balance bigint;
  v_new_balance bigint;
  v_server_seed text;
  v_server_seed_hash text;
  v_nonce integer;
  v_hash text;
  v_roll integer;
  v_side text;
  v_won boolean;
  v_multiplier numeric;
  v_payout bigint := 0;
  v_round_id uuid;
  v_profile record;
begin
  if not exists (select 1 from feature_flags where key = 'casino_enabled' and enabled) then
    raise exception 'Casino is currently disabled.';
  end if;

  select * into v_profile from profiles where id = p_user_id;
  if v_profile.frozen then raise exception 'Account frozen.'; end if;

  select * into v_game from casino_games where id = p_game_id and enabled;
  if not found then raise exception 'Game not available.'; end if;

  if p_stake_cents < v_game.min_bet_cents then raise exception 'Below minimum bet.'; end if;
  if p_stake_cents > v_game.max_bet_cents then raise exception 'Above maximum bet.'; end if;
  if p_choice not in ('heads', 'tails') then raise exception 'Invalid choice.'; end if;

  v_server_seed := gen_random_uuid()::text || gen_random_uuid()::text;
  v_server_seed_hash := encode(sha256(v_server_seed::bytea), 'hex');

  select coalesce(max(nonce), -1) + 1 into v_nonce
    from casino_rounds where user_id = p_user_id and game_id = p_game_id;

  v_hash := encode(hmac((p_client_seed || ':' || v_nonce::text)::bytea, v_server_seed::bytea, 'sha256'), 'hex');
  v_roll := (('x' || substring(v_hash from 1 for 8))::bit(32)::integer % 2);
  v_side := case when v_roll = 0 then 'heads' else 'tails' end;

  v_won := (v_side = p_choice);
  v_multiplier := (10000.0 - v_game.house_edge_bps) / 10000.0 * 2.0;

  if v_won then v_payout := floor(p_stake_cents::numeric * v_multiplier); end if;

  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  if v_balance < p_stake_cents then raise exception 'Insufficient balance.'; end if;
  v_new_balance := v_balance - p_stake_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into casino_rounds (user_id, game_id, stake_cents, payout_cents, server_seed_hash, server_seed, client_seed, nonce, result)
  values (p_user_id, p_game_id, p_stake_cents, v_payout, v_server_seed_hash, v_server_seed, p_client_seed, v_nonce,
    jsonb_build_object('game_type', 'coinflip', 'side', v_side, 'choice', p_choice, 'won', v_won, 'multiplier', round(v_multiplier, 4)))
  returning id into v_round_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, -p_stake_cents, v_new_balance, 'casino_stake', 'casino_rounds', v_round_id::text);

  if v_payout > 0 then
    v_new_balance := v_new_balance + v_payout;
    update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;
    insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
    values (p_user_id, v_payout, v_new_balance, 'casino_win', 'casino_rounds', v_round_id::text);
  end if;

  return jsonb_build_object('round_id', v_round_id, 'side', v_side, 'won', v_won, 'payout', v_payout, 'server_seed_hash', v_server_seed_hash);
end;
$$;


-- ============================================================
-- START MINES
-- Deducts the stake, generates mine positions from provably fair
-- seed, stores them in the round's result. Returns round_id.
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
set search_path = public
as $$
declare
  v_game record;
  v_balance bigint;
  v_new_balance bigint;
  v_server_seed text;
  v_server_seed_hash text;
  v_nonce integer;
  v_hash text;
  v_mine_positions integer[] := '{}';
  v_pos integer;
  v_round_id uuid;
  v_i integer;
  v_profile record;
begin
  if not exists (select 1 from feature_flags where key = 'casino_enabled' and enabled) then
    raise exception 'Casino is currently disabled.';
  end if;

  select * into v_profile from profiles where id = p_user_id;
  if v_profile.frozen then raise exception 'Account frozen.'; end if;

  select * into v_game from casino_games where id = p_game_id and enabled;
  if not found then raise exception 'Game not available.'; end if;

  if p_stake_cents < v_game.min_bet_cents then raise exception 'Below minimum bet.'; end if;
  if p_stake_cents > v_game.max_bet_cents then raise exception 'Above maximum bet.'; end if;
  if p_mine_count < 1 or p_mine_count > 24 then raise exception 'Mine count must be 1-24.'; end if;

  v_server_seed := gen_random_uuid()::text || gen_random_uuid()::text;
  v_server_seed_hash := encode(sha256(v_server_seed::bytea), 'hex');

  select coalesce(max(nonce), -1) + 1 into v_nonce
    from casino_rounds where user_id = p_user_id and game_id = p_game_id;

  -- Generate mine positions using the seed
  for v_i in 0..(p_mine_count - 1) loop
    v_hash := encode(hmac((p_client_seed || ':' || v_nonce || ':mine:' || v_i)::bytea, v_server_seed::bytea, 'sha256'), 'hex');
    v_pos := abs(('x' || substring(v_hash from 1 for 8))::bit(32)::integer) % 25;
    -- Avoid duplicates
    while v_pos = any(v_mine_positions) loop
      v_pos := (v_pos + 1) % 25;
    end loop;
    v_mine_positions := v_mine_positions || v_pos;
  end loop;

  -- Deduct stake
  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  if v_balance < p_stake_cents then raise exception 'Insufficient balance.'; end if;
  v_new_balance := v_balance - p_stake_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into casino_rounds (user_id, game_id, stake_cents, payout_cents, server_seed_hash, server_seed, client_seed, nonce, result)
  values (p_user_id, p_game_id, p_stake_cents, 0, v_server_seed_hash, v_server_seed, p_client_seed, v_nonce,
    jsonb_build_object(
      'game_type', 'mines',
      'mine_count', p_mine_count,
      'mine_positions', to_jsonb(v_mine_positions),
      'revealed', '[]'::jsonb,
      'status', 'active',
      'house_edge_bps', v_game.house_edge_bps
    ))
  returning id into v_round_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, -p_stake_cents, v_new_balance, 'casino_stake', 'casino_rounds', v_round_id::text);

  return jsonb_build_object('round_id', v_round_id, 'server_seed_hash', v_server_seed_hash);
end;
$$;


-- ============================================================
-- REVEAL MINE TILE
-- Reveals one tile. If mine, game over (no payout). If safe, game
-- continues. Returns whether it was a mine and updated state.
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
  v_round record;
  v_mine_positions integer[];
  v_revealed integer[];
  v_is_mine boolean;
  v_new_revealed jsonb;
begin
  select * into v_round from casino_rounds where id = p_round_id and user_id = p_user_id for update;
  if not found then raise exception 'Round not found.'; end if;
  if v_round.result->>'status' <> 'active' then raise exception 'Game already ended.'; end if;
  if p_tile_index < 0 or p_tile_index > 24 then raise exception 'Invalid tile index.'; end if;

  -- Parse mine positions
  select array_agg(val::integer) into v_mine_positions
    from jsonb_array_elements_text(v_round.result->'mine_positions') as val;

  -- Parse already revealed tiles
  select coalesce(array_agg(val::integer), '{}') into v_revealed
    from jsonb_array_elements_text(v_round.result->'revealed') as val;

  if p_tile_index = any(v_revealed) then raise exception 'Tile already revealed.'; end if;

  v_is_mine := p_tile_index = any(v_mine_positions);

  if v_is_mine then
    -- Game over: reveal all mines
    update casino_rounds
    set result = v_round.result || jsonb_build_object('status', 'lost')
    where id = p_round_id;

    return jsonb_build_object('is_mine', true, 'mine_positions', v_round.result->'mine_positions');
  else
    -- Add tile to revealed list
    v_new_revealed := v_round.result->'revealed' || to_jsonb(p_tile_index);
    update casino_rounds
    set result = jsonb_set(v_round.result, '{revealed}', v_new_revealed)
    where id = p_round_id;

    return jsonb_build_object('is_mine', false);
  end if;
end;
$$;


-- ============================================================
-- CASHOUT MINES
-- Pays out the current multiplier × stake to the user.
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
  v_round record;
  v_revealed integer[];
  v_mine_count integer;
  v_house_edge_bps integer;
  v_revealed_count integer;
  v_prob numeric := 1.0;
  v_multiplier numeric;
  v_payout bigint;
  v_balance bigint;
  v_new_balance bigint;
  v_i integer;
begin
  select * into v_round from casino_rounds where id = p_round_id and user_id = p_user_id for update;
  if not found then raise exception 'Round not found.'; end if;
  if v_round.result->>'status' <> 'active' then raise exception 'Game already ended.'; end if;

  select coalesce(array_agg(val::integer), '{}') into v_revealed
    from jsonb_array_elements_text(v_round.result->'revealed') as val;

  v_revealed_count := coalesce(array_length(v_revealed, 1), 0);
  if v_revealed_count = 0 then raise exception 'Must reveal at least one tile.'; end if;

  v_mine_count := (v_round.result->>'mine_count')::integer;
  v_house_edge_bps := (v_round.result->>'house_edge_bps')::integer;

  -- Calculate multiplier: product of (total_remaining - i) / (safe_remaining - i) for each reveal
  for v_i in 0..(v_revealed_count - 1) loop
    v_prob := v_prob * (25 - v_mine_count - v_i)::numeric / (25 - v_i)::numeric;
  end loop;
  v_multiplier := (1.0 / v_prob) * ((10000 - v_house_edge_bps)::numeric / 10000);
  v_payout := floor(v_round.stake_cents::numeric * v_multiplier);

  -- Credit wallet
  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  v_new_balance := v_balance + v_payout;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  -- Update round
  update casino_rounds
  set payout_cents = v_payout,
      result = v_round.result || jsonb_build_object('status', 'won', 'multiplier', round(v_multiplier, 4))
  where id = p_round_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, v_payout, v_new_balance, 'casino_win', 'casino_rounds', p_round_id::text);

  return jsonb_build_object(
    'payout', v_payout,
    'multiplier', round(v_multiplier, 4),
    'new_balance', v_new_balance,
    'mine_positions', v_round.result->'mine_positions'
  );
end;
$$;


-- ============================================================
-- PLAY ROULETTE (provably fair, single-zero European)
-- Numbers 0-36. Bet types: red, black, green, odd, even, 1-18,
-- 19-36, number (exact).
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
set search_path = public
as $$
declare
  v_game record;
  v_balance bigint;
  v_new_balance bigint;
  v_server_seed text;
  v_server_seed_hash text;
  v_nonce integer;
  v_hash text;
  v_number integer;
  v_color text;
  v_won boolean := false;
  v_payout bigint := 0;
  v_payout_multiplier integer;
  v_round_id uuid;
  v_profile record;
  v_red_numbers integer[] := array[1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];
begin
  if not exists (select 1 from feature_flags where key = 'casino_enabled' and enabled) then
    raise exception 'Casino is currently disabled.';
  end if;

  select * into v_profile from profiles where id = p_user_id;
  if v_profile.frozen then raise exception 'Account frozen.'; end if;

  select * into v_game from casino_games where id = p_game_id and enabled;
  if not found then raise exception 'Game not available.'; end if;

  if p_stake_cents < v_game.min_bet_cents then raise exception 'Below minimum bet.'; end if;
  if p_stake_cents > v_game.max_bet_cents then raise exception 'Above maximum bet.'; end if;
  if p_bet_type not in ('red', 'black', 'green', 'odd', 'even', '1-18', '19-36', 'number') then
    raise exception 'Invalid bet type.';
  end if;
  if p_bet_type = 'number' and (p_bet_value < 0 or p_bet_value > 36) then
    raise exception 'Invalid number. Must be 0-36.';
  end if;

  v_server_seed := gen_random_uuid()::text || gen_random_uuid()::text;
  v_server_seed_hash := encode(sha256(v_server_seed::bytea), 'hex');

  select coalesce(max(nonce), -1) + 1 into v_nonce
    from casino_rounds where user_id = p_user_id and game_id = p_game_id;

  v_hash := encode(hmac((p_client_seed || ':' || v_nonce::text)::bytea, v_server_seed::bytea, 'sha256'), 'hex');
  v_number := abs(('x' || substring(v_hash from 1 for 8))::bit(32)::integer) % 37;

  -- Determine color
  if v_number = 0 then v_color := 'green';
  elsif v_number = any(v_red_numbers) then v_color := 'red';
  else v_color := 'black';
  end if;

  -- Determine win
  case p_bet_type
    when 'red' then v_won := v_color = 'red'; v_payout_multiplier := 2;
    when 'black' then v_won := v_color = 'black'; v_payout_multiplier := 2;
    when 'green' then v_won := v_number = 0; v_payout_multiplier := 36;
    when 'odd' then v_won := v_number > 0 and v_number % 2 = 1; v_payout_multiplier := 2;
    when 'even' then v_won := v_number > 0 and v_number % 2 = 0; v_payout_multiplier := 2;
    when '1-18' then v_won := v_number >= 1 and v_number <= 18; v_payout_multiplier := 2;
    when '19-36' then v_won := v_number >= 19 and v_number <= 36; v_payout_multiplier := 2;
    when 'number' then v_won := v_number = p_bet_value; v_payout_multiplier := 36;
  end case;

  if v_won then v_payout := p_stake_cents * v_payout_multiplier; end if;

  -- Process wallet
  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  if v_balance < p_stake_cents then raise exception 'Insufficient balance.'; end if;
  v_new_balance := v_balance - p_stake_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into casino_rounds (user_id, game_id, stake_cents, payout_cents, server_seed_hash, server_seed, client_seed, nonce, result)
  values (p_user_id, p_game_id, p_stake_cents, v_payout, v_server_seed_hash, v_server_seed, p_client_seed, v_nonce,
    jsonb_build_object(
      'game_type', 'roulette', 'number', v_number, 'color', v_color,
      'bet_type', p_bet_type, 'bet_value', p_bet_value,
      'won', v_won, 'multiplier', v_payout_multiplier
    ))
  returning id into v_round_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, -p_stake_cents, v_new_balance, 'casino_stake', 'casino_rounds', v_round_id::text);

  if v_payout > 0 then
    v_new_balance := v_new_balance + v_payout;
    update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;
    insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
    values (p_user_id, v_payout, v_new_balance, 'casino_win', 'casino_rounds', v_round_id::text);
  end if;

  return jsonb_build_object('round_id', v_round_id, 'number', v_number, 'color', v_color, 'won', v_won, 'payout', v_payout, 'server_seed_hash', v_server_seed_hash);
end;
$$;


-- Grant execute
grant execute on function public.play_coinflip to authenticated;
grant execute on function public.start_mines to authenticated;
grant execute on function public.reveal_mine_tile to authenticated;
grant execute on function public.cashout_mines to authenticated;
grant execute on function public.play_roulette to authenticated;
