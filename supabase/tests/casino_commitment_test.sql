-- Commit-reveal server seeds (0014): the hash is shown before any bet, the seed
-- only when the player rotates it, and every result can then be recomputed.
begin;
\ir _helpers.psql
select no_plan();

update public.feature_flags set enabled = true where key = 'casino_enabled';

do $$
begin
  perform tests.create_user('fay', '+237690010001');   -- plays, rotates, verifies
  perform tests.create_user('gus', '+237690010002');   -- another player, no money
  perform tests.fund(tests.id('fay'), 10000000);       -- 100 000 FCFA

  insert into public.casino_games (id, slug, name, house_edge_bps, min_bet_cents, max_bet_cents, enabled)
  values
    (tests.new_id('dice'),     'test-dice',     'Test dice',     100, 10000, 5000000, true),
    (tests.new_id('coinflip'), 'test-coinflip', 'Test coinflip', 100, 10000, 5000000, true),
    (tests.new_id('roulette'), 'test-roulette', 'Test roulette', 270, 10000, 5000000, true),
    (tests.new_id('mines'),    'test-mines',    'Test mines',    100, 10000, 5000000, true);
end $$;

-- The published recipe, written out independently of fair_uint32: the first
-- 8 hex characters of HMAC-SHA256(key = server seed, message) as an integer.
create function tests.fair_n(p_server_seed text, p_message text)
returns bigint
language sql
immutable
as $$
  select ('x' || lpad(substring(encode(extensions.hmac(convert_to(p_message, 'UTF8'),
                                                       convert_to(p_server_seed, 'UTF8'), 'sha256'), 'hex')
                                from 1 for 8), 16, '0'))::bit(64)::bigint;
$$;

-- Mines board from the recipe: Fisher-Yates over tiles 0..24, positions 1..25.
create function tests.mines_board(p_server_seed text, p_client_seed text, p_nonce integer, p_mines integer)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_tiles integer[] := array(select generate_series(0, 24));
  v_i integer;
  v_j integer;
  v_tmp integer;
begin
  for v_i in 1..p_mines loop
    v_j := v_i + (tests.fair_n(p_server_seed, p_client_seed || ':' || p_nonce || ':' || v_i) % (26 - v_i))::integer;
    v_tmp := v_tiles[v_i];
    v_tiles[v_i] := v_tiles[v_j];
    v_tiles[v_j] := v_tmp;
  end loop;
  return to_jsonb(v_tiles[1:p_mines]);
end;
$$;


-- ---------------------------------------------------- the commitment -------

select tests.authenticate_as(tests.id('fay'));
select tests.try_jsonb($$ select public.casino_get_seed_commitment(tests.id('fay')) $$) as c0 \gset
select ok((:'c0'::jsonb ->> 'server_seed_hash') ~ '^[0-9a-f]{64}$',
  'commitment: a SHA-256 hash is shown before the first bet');
select tests.field_is(:'c0', 'nonce', '0', 'commitment: the first pair starts at nonce 0');
select ok((:'c0'::jsonb ->> 'client_seed') ~ '^[A-Za-z0-9._-]{1,64}$',
  'commitment: a random client seed is set');
select ok(not (:'c0'::jsonb ? 'server_seed'),
  'commitment: the server seed itself is not returned');
select tests.field_is(:'c0', 'previous', null, 'commitment: nothing revealed yet');

select tests.try_jsonb($$ select public.casino_get_seed_commitment(tests.id('fay')) $$) as c0_again \gset
select is(:'c0_again'::jsonb ->> 'server_seed_hash', :'c0'::jsonb ->> 'server_seed_hash',
  'commitment: asking again shows the same pair');


-- ---------------------------------------- the active seed stays secret -----

select is(tests.visible_count('select server_seed from public.casino_seeds'), 0::bigint,
  'secret: the player cannot read her active server seed from the table');
select throws_ok($$ update public.casino_seeds set revealed_at = now() $$,
  '42501', null, 'secret: the player cannot mark her pair as revealed');
select throws_ok($$ select public.casino_lock_active_seed(tests.id('fay')) $$,
  '42501', null, 'secret: the internal helper that returns the pair is not callable');
select throws_ok($$ select public.casino_take_nonce(tests.id('fay')) $$,
  '42501', null, 'secret: the internal nonce helper is not callable');
select tests.as_anon();
select cmp_ok(tests.visible_count('select * from public.casino_seeds'), '<=', 0::bigint,
  'secret: anon reads no seed pairs');
select tests.as_owner();


-- ------------------------------------------------- bets use the pair -------

select tests.authenticate_as(tests.id('fay'));
select tests.try_jsonb($$ select public.play_dice(tests.id('fay'), tests.id('dice'), 20000, 'ignored-a', 50, true) $$) as b0 \gset
select tests.field_is(:'b0', 'nonce', '0', 'dice: the first bet uses nonce 0');
select is(:'b0'::jsonb ->> 'server_seed_hash', :'c0'::jsonb ->> 'server_seed_hash',
  'dice: the bet is made against the committed hash');
select is(:'b0'::jsonb ->> 'client_seed', :'c0'::jsonb ->> 'client_seed',
  'dice: the pair''s client seed decides, not the argument');
select ok(not (:'b0'::jsonb ? 'server_seed'), 'dice: the result does not reveal the server seed');

select tests.try_jsonb($$ select public.casino_get_seed_commitment(tests.id('fay')) $$) as c1 \gset
select tests.field_is(:'c1', 'nonce', '1', 'nonce: one bet moves the next nonce to 1');
select is(:'c1'::jsonb ->> 'server_seed_hash', :'c0'::jsonb ->> 'server_seed_hash',
  'nonce: the pair itself does not change between bets');

select tests.try_jsonb($$ select public.play_coinflip(tests.id('fay'), tests.id('coinflip'), 20000, 'ignored-b', 'heads') $$) as b1 \gset
select tests.field_is(:'b1', 'nonce', '1', 'coin flip: next bet, nonce 1');
select tests.try_jsonb($$ select public.play_roulette(tests.id('fay'), tests.id('roulette'), 20000, 'ignored-c', 'red', 0) $$) as b2 \gset
select tests.field_is(:'b2', 'nonce', '2', 'roulette: next bet, nonce 2');
select tests.try_jsonb($$ select public.start_mines(tests.id('fay'), tests.id('mines'), 20000, 'ignored-d', 3) $$) as b3 \gset
select tests.field_is(:'b3', 'nonce', '3', 'mines: the board is drawn with nonce 3');
select is(:'b3'::jsonb ->> 'server_seed_hash', :'c0'::jsonb ->> 'server_seed_hash',
  'mines: the board comes from the committed seed');

select throws_ok($$ select public.play_dice(tests.id('fay'), tests.id('dice'), 5000, 'x', 50, true) $$,
  'P0001', 'Below minimum bet.', 'refused bet: below the minimum');
select tests.try_jsonb($$ select public.casino_get_seed_commitment(tests.id('fay')) $$) as c4 \gset
select tests.field_is(:'c4', 'nonce', '4', 'nonce: four bets made, a refused one uses no nonce');

select is(tests.visible_count('select 1 from public.casino_rounds where server_seed is not null'), 0::bigint,
  'secret: none of her rounds shows a server seed before rotation');
select tests.as_owner();

select results_eq(
  format($q$ select nonce, result ->> 'game_type', client_seed, server_seed is null
               from public.casino_rounds where user_id = %L order by nonce $q$, tests.id('fay')),
  format($q$ values (0, 'dice'::text, %1$L::text, true), (1, 'coinflip', %1$L, true),
                    (2, 'roulette', %1$L, true), (3, 'mines', %1$L, true) $q$, :'c0'::jsonb ->> 'client_seed'),
  'rounds: each stores its nonce and the pair''s client seed, and no server seed');
select is(
  (select count(*)::int from public.casino_rounds
    where user_id = tests.id('fay') and server_seed_hash = (:'c0'::jsonb ->> 'server_seed_hash')),
  4, 'rounds: each stores the committed hash');


-- ----------------------------------------------------------- rotation ------

select tests.authenticate_as(tests.id('fay'));
select throws_ok(
  $$ select public.casino_rotate_seed(tests.id('fay'), null) $$,
  'P0001', 'Finish your current Mines game first.',
  'rotate: refused while a Mines board drawn from this seed is open');
select tests.as_owner();

select (result -> 'mine_positions' ->> 0)::int as mine_tile
  from public.casino_rounds
 where id = (:'b3'::jsonb ->> 'round_id')::uuid \gset
select tests.authenticate_as(tests.id('fay'));
select lives_ok(format('select public.reveal_mine_tile(%L, %L, %s)', tests.id('fay'), :'b3'::jsonb ->> 'round_id', :mine_tile),
  'mines: fay steps on a mine, the round ends');

select throws_ok($$ select public.casino_rotate_seed(tests.id('fay'), 'bad seed!') $$,
  'P0001', 'Invalid client seed.', 'rotate: a client seed with spaces or symbols is refused');
select throws_ok(format('select public.casino_rotate_seed(%L, %L)', tests.id('fay'), repeat('a', 65)),
  'P0001', 'Invalid client seed.', 'rotate: a client seed longer than 64 characters is refused');
select tests.authenticate_as(tests.id('gus'));
select throws_ok($$ select public.casino_rotate_seed(tests.id('fay'), null) $$,
  'P0001', 'Not authorized.', 'rotate: nobody can rotate another player''s seed');
select throws_ok($$ select public.casino_get_seed_commitment(tests.id('fay')) $$,
  'P0001', 'Not authorized.', 'commitment: nobody can read another player''s commitment');

select tests.authenticate_as(tests.id('fay'));
select tests.try_jsonb($$ select public.casino_rotate_seed(tests.id('fay'), 'my-own-seed') $$) as r \gset
select is(:'r'::jsonb -> 'previous' ->> 'server_seed_hash', :'c0'::jsonb ->> 'server_seed_hash',
  'rotate: reveals the pair whose hash was shown before the first bet');
select is(encode(sha256(convert_to(:'r'::jsonb -> 'previous' ->> 'server_seed', 'UTF8')), 'hex'),
          :'c0'::jsonb ->> 'server_seed_hash',
  'rotate: sha256 of the revealed server seed equals the hash committed before betting');
select is(:'r'::jsonb -> 'previous' ->> 'nonce', '4', 'rotate: the final nonce is the number of bets made (4)');
select is(:'r'::jsonb -> 'previous' ->> 'client_seed', :'c0'::jsonb ->> 'client_seed',
  'rotate: the revealed pair carries its client seed');
select tests.field_is(:'r', 'client_seed', 'my-own-seed', 'rotate: the new pair uses the chosen client seed');
select tests.field_is(:'r', 'nonce', '0', 'rotate: the new pair starts at nonce 0');
select isnt(:'r'::jsonb ->> 'server_seed_hash', :'c0'::jsonb ->> 'server_seed_hash',
  'rotate: a new server seed is committed');
select ok(not (:'r'::jsonb ? 'server_seed'), 'rotate: the new server seed stays secret');

select :'r'::jsonb -> 'previous' ->> 'server_seed' as seed \gset

select is(tests.visible_count('select 1 from public.casino_seeds where revealed_at is not null'), 1::bigint,
  'reveal: the player can now read the revealed pair');
select is((select server_seed from public.casino_seeds), :'seed',
  'reveal: and only that one: the table shows the revealed seed, not the new active one');
select is(tests.visible_count('select 1 from public.casino_seeds where revealed_at is null'), 0::bigint,
  'secret: the new active pair is unreadable');
select is(tests.visible_count(format('select 1 from public.casino_rounds where server_seed = %L', :'seed')), 4::bigint,
  'reveal: the seed is written onto the 4 rounds it decided');

select tests.try_jsonb($$ select public.casino_get_seed_commitment(tests.id('fay')) $$) as c5 \gset
select is(:'c5'::jsonb -> 'previous' ->> 'server_seed', :'seed',
  'commitment: after a reload the last revealed seed is still shown');
select is(:'c5'::jsonb ->> 'server_seed_hash', :'r'::jsonb ->> 'server_seed_hash',
  'commitment: and the new hash is the active one');
select tests.as_owner();


-- ------------------------------------------------- results recompute -------

select is(
  (select count(*)::int from public.casino_rounds
    where user_id = tests.id('fay') and server_seed = :'seed'
      and encode(sha256(convert_to(server_seed, 'UTF8')), 'hex') = server_seed_hash),
  4, 'recompute: 4 rounds hold the revealed seed, which hashes to their stored hash');
select is_empty(
  format($q$
    select r.nonce, r.result ->> 'game_type'
      from public.casino_rounds r
     where r.user_id = %L and r.server_seed_hash = %L
       and not coalesce(case r.result ->> 'game_type'
             when 'dice' then (r.result ->> 'roll')::int
                              = tests.fair_n(r.server_seed, r.client_seed || ':' || r.nonce) %% 100 + 1
             when 'coinflip' then r.result ->> 'side'
                              = case when tests.fair_n(r.server_seed, r.client_seed || ':' || r.nonce) %% 2 = 0
                                     then 'heads' else 'tails' end
             when 'roulette' then (r.result ->> 'number')::int
                              = tests.fair_n(r.server_seed, r.client_seed || ':' || r.nonce) %% 37
             when 'mines' then r.result -> 'mine_positions'
                              = tests.mines_board(r.server_seed, r.client_seed, r.nonce, (r.result ->> 'mine_count')::int)
           end, false) $q$,
    tests.id('fay'), :'c0'::jsonb ->> 'server_seed_hash'),
  'recompute: dice, coin flip, roulette and the Mines board all follow from seed, client seed and nonce');
select is(
  (select (result ->> 'roll')::int from public.casino_rounds where id = (:'b0'::jsonb ->> 'round_id')::uuid),
  (:'b0'::jsonb ->> 'roll')::int,
  'recompute: the stored roll is the one the player was shown');


-- ------------------------------------------------ the next pair is used ----

select tests.authenticate_as(tests.id('fay'));
select tests.try_jsonb($$ select public.play_dice(tests.id('fay'), tests.id('dice'), 20000, 'ignored-e', 50, false) $$) as b5 \gset
select tests.field_is(:'b5', 'nonce', '0', 'new pair: the next bet uses nonce 0');
select is(:'b5'::jsonb ->> 'server_seed_hash', :'r'::jsonb ->> 'server_seed_hash',
  'new pair: the bet uses the newly committed hash');
select tests.field_is(:'b5', 'client_seed', 'my-own-seed', 'new pair: and the chosen client seed');
select is(tests.visible_count(format('select 1 from public.casino_rounds where id = %L and server_seed is null',
                                     :'b5'::jsonb ->> 'round_id')), 1::bigint,
  'new pair: its round shows no server seed until the next rotation');
select tests.as_owner();


-- ------------------------------------------------------ another player -----

select tests.authenticate_as(tests.id('gus'));
select throws_ok($$ select public.play_dice(tests.id('gus'), tests.id('dice'), 10000, 'x', 50, true) $$,
  'P0001', 'Insufficient balance.', 'gus: a bet he cannot pay is refused');
select tests.try_jsonb($$ select public.casino_get_seed_commitment(tests.id('gus')) $$) as g \gset
select tests.field_is(:'g', 'nonce', '0', 'gus: the refused bet used no nonce');
select isnt(:'g'::jsonb ->> 'server_seed_hash', :'r'::jsonb ->> 'server_seed_hash',
  'gus: every player has a pair of her own');
select tests.as_owner();
select is((select count(*)::int from public.casino_seeds where user_id = tests.id('gus') and revealed_at is null), 1,
  'gus: exactly one active pair');


-- ---------------------------------------------------------- privileges -----

select is_empty(
  $$ select p.oid::regprocedure::text
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.proname in ('casino_new_seed_pair', 'casino_lock_active_seed', 'casino_take_nonce', 'casino_open_round')
        and (has_function_privilege('authenticated', p.oid, 'execute')
             or has_function_privilege('anon', p.oid, 'execute')) $$,
  'privileges: no seed helper is executable by authenticated or anon');
select ok(has_function_privilege('authenticated', 'public.casino_get_seed_commitment(uuid)', 'execute')
          and has_function_privilege('authenticated', 'public.casino_rotate_seed(uuid, text)', 'execute'),
  'privileges: signed-in players can read their commitment and rotate');
select ok(not has_function_privilege('anon', 'public.casino_get_seed_commitment(uuid)', 'execute')
          and not has_function_privilege('anon', 'public.casino_rotate_seed(uuid, text)', 'execute'),
  'privileges: visitors cannot');
select is_empty(
  $$ select p.oid::regprocedure::text from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = 'casino_open_round'
        and pg_get_function_identity_arguments(p.oid) like '%p_server_seed text%' $$,
  'privileges: the old casino_open_round that stored a per-round seed is gone');


-- ------------------------------------------------------ reconciliation -----

select is_empty(
  $$ select * from tests.ledger_mismatches() $$,
  'reconciliation: every wallet equals its latest ledger balance and its ledger sum');

select * from finish();
rollback;
