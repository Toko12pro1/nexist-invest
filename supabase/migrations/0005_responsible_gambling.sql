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
