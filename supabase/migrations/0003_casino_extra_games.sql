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
