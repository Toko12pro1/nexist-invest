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
