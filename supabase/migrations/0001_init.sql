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
