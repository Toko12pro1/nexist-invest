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
