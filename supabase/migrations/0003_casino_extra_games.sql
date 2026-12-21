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
