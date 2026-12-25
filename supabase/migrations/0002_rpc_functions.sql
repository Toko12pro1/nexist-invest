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
