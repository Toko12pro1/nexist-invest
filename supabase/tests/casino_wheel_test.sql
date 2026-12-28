-- Money Wheel (0014): an exact return to player, stakes and payouts through the
-- wallet and the ledger, the max-win and daily caps, and the usual casino limits.
begin;
\ir _helpers.psql
select no_plan();

update public.feature_flags set enabled = true where key = 'casino_enabled';

do $$
begin
  perform tests.create_user('hal', '+237690011001');   -- spins
  perform tests.create_user('ivy', '+237690011002');   -- limits, and the shared daily cap
  perform tests.create_user('admin', '+237690011099', true);
  perform tests.fund(tests.id('hal'), 10000000);       -- 100 000 FCFA each
  perform tests.fund(tests.id('ivy'), 10000000);
end $$;

-- The wheel row the migration created, opened up for the test.
update public.casino_games
   set enabled = true, house_edge_bps = 500, min_bet_cents = 10000, max_bet_cents = 5000000,
       max_win_cents = null, daily_payout_cap_cents = null
 where slug = 'wheel';
insert into tests.ids (name, id) select 'wheel', id from public.casino_games where slug = 'wheel';

-- The published recipe, independently of fair_uint32 and play_wheel.
create function tests.fair_n(p_server_seed text, p_message text)
returns bigint
language sql
immutable
as $$
  select ('x' || lpad(substring(encode(extensions.hmac(convert_to(p_message, 'UTF8'),
                                                       convert_to(p_server_seed, 'UTF8'), 'sha256'), 'hex')
                                from 1 for 8), 16, '0'))::bit(64)::bigint;
$$;

create function tests.wheel_segment_of(p_roll integer, p_edge integer)
returns integer
language sql
stable
as $$
  select s.segment
    from (select segment, sum(weight) over (order by segment) as upto
            from public.casino_wheel_segments(p_edge)) s
   where p_roll < s.upto
   order by s.segment
   limit 1;
$$;

-- Gives the user a known active seed pair whose next nonce lands on p_segment,
-- so a spin's outcome is fixed in advance. Returns that nonce.
create function tests.force_wheel_segment(p_user uuid, p_segment integer)
returns integer
language plpgsql
as $$
declare
  v_edge integer := (select house_edge_bps from public.casino_games where slug = 'wheel');
  v_seed text := 'wheel-test-server-seed';
  v_client text := 'wheel-test';
  v_nonce integer := 0;
begin
  while tests.wheel_segment_of((tests.fair_n(v_seed, v_client || ':' || v_nonce) % 10000)::integer, v_edge)
        is distinct from p_segment loop
    v_nonce := v_nonce + 1;
    if v_nonce > 100000 then raise exception 'tests.force_wheel_segment: no nonce found'; end if;
  end loop;
  update public.casino_seeds
     set server_seed = v_seed, server_seed_hash = encode(sha256(convert_to(v_seed, 'UTF8')), 'hex'),
         client_seed = v_client, nonce = v_nonce
   where user_id = p_user and revealed_at is null;
  if not found then
    insert into public.casino_seeds (user_id, server_seed, server_seed_hash, client_seed, nonce)
    values (p_user, v_seed, encode(sha256(convert_to(v_seed, 'UTF8')), 'hex'), v_client, v_nonce);
  end if;
  return v_nonce;
end;
$$;

create function tests.casino_ledger(p_user uuid)
returns table (entry_type text, amount_cents bigint)
language sql
stable
as $$
  select entry_type, amount_cents from public.ledger_entries
   where user_id = p_user and entry_type in ('casino_stake', 'casino_win')
   order by id;
$$;


-- ------------------------------------------------- return to player --------

select is_empty(
  $$ select e
       from generate_series(0, 1000) as e
      where (select sum(weight) from public.casino_wheel_segments(e)) <> 10000
         or (select min(weight) from public.casino_wheel_segments(e)) < 0
         or (select sum(weight::bigint * multiplier_bps) from public.casino_wheel_segments(e)) <> 10000::bigint * (10000 - e) $$,
  'rtp: for every edge from 0 to 10 % the weights sum to 10 000, none is negative, and RTP = 1 - edge exactly');
select is(
  (select sum(weight::numeric * multiplier_bps) / 10000 / 10000 from public.casino_wheel_segments(500)),
  0.95::numeric, 'rtp: at the default 5 % edge the wheel returns 95 %');
select results_eq(
  $$ select segment, multiplier_bps, weight from public.casino_wheel_segments(500) order by segment $$,
  $$ values (0, 0, 5000), (1, 5000, 1000), (2, 12000, 1000), (3, 15000, 1000),
            (4, 20000, 1000), (5, 30000, 600), (6, 50000, 300), (7, 100000, 100) $$,
  'rtp: the 5 % table is 0x 50 %, 0.5x 10 %, 1.2x / 1.5x / 2x 10 % each, 3x 6 %, 5x 3 %, 10x 1 %');
select is(
  (select sum(weight) from public.casino_wheel_segments(777) where multiplier_bps < 10000), 6000::bigint,
  'rtp: six spins in ten pay back less than the stake, whatever the edge');
select throws_ok($$ select * from public.casino_wheel_segments(1001) $$,
  'P0001', 'Wheel house edge must be between 0 and 10%.', 'rtp: an edge above 10 % has no table');

select tests.authenticate_as(tests.id('admin'));
select throws_ok($$ update public.casino_games set house_edge_bps = 1500 where slug = 'wheel' $$,
  '23514', null, 'config: the wheel''s house edge cannot be set above 10 %');
select lives_ok($$ update public.casino_games set house_edge_bps = 500 where slug = 'wheel' $$,
  'config: the admin can edit the wheel');
select tests.as_owner();


-- ----------------------------------------------- stake and payout ----------

select tests.authenticate_as(tests.id('hal'));
select lives_ok($$ select public.casino_get_seed_commitment(tests.id('hal')) $$, 'hal: gets his first seed pair');
select tests.as_owner();
select tests.force_wheel_segment(tests.id('hal'), 7) as n10 \gset

select tests.authenticate_as(tests.id('hal'));
select tests.try_jsonb($$ select public.play_wheel(tests.id('hal'), 20000) $$) as s1 \gset
select tests.field_is(:'s1', 'segment', '7', 'spin: the committed seed and nonce land on 10x');
select tests.field_is(:'s1', 'payout', '200000', 'spin: 200 FCFA at 10x pays 2 000 FCFA');
select tests.field_is(:'s1', 'capped', 'false', 'spin: no cap configured, none applied');
select tests.field_is(:'s1', 'nonce', :'n10', 'spin: the round used the pair''s next nonce');
select tests.field_is(:'s1', 'won', 'true', 'spin: a payout above the stake is a win');
select tests.as_owner();
select is(tests.balance(tests.id('hal')), (10000000 - 20000 + 200000)::bigint,
  'spin: the wallet lost the stake and gained the payout');
select results_eq($$ select * from tests.casino_ledger(tests.id('hal')) $$,
  $$ values ('casino_stake'::text, -20000::bigint), ('casino_win', 200000) $$,
  'spin: one stake entry and one win entry in the ledger');
select results_eq(
  format($q$ select stake_cents, payout_cents, nonce, client_seed, server_seed is null, result ->> 'game_type',
                    (result ->> 'roll')::int, (result ->> 'house_edge_bps')::int
               from public.casino_rounds where id = %L $q$, :'s1'::jsonb ->> 'round_id'),
  format($q$ values (20000::bigint, 200000::bigint, %s, 'wheel-test'::text, true, 'wheel'::text, %s, 500) $q$,
         :n10, :'s1'::jsonb ->> 'roll'),
  'spin: the round stores stake, payout, nonce, client seed, roll and edge, and no server seed');
select is(
  (select tests.wheel_segment_of((tests.fair_n('wheel-test-server-seed', 'wheel-test:' || :n10) % 10000)::integer, 500)),
  (:'s1'::jsonb ->> 'segment')::int,
  'spin: the segment is recomputed from server seed, client seed and nonce');

select tests.force_wheel_segment(tests.id('hal'), 0) as n0 \gset
select tests.authenticate_as(tests.id('hal'));
select tests.try_jsonb($$ select public.play_wheel(tests.id('hal'), 20000) $$) as s2 \gset
select tests.field_is(:'s2', 'segment', '0', 'spin: 0x');
select tests.field_is(:'s2', 'payout', '0', 'spin: 0x pays nothing');
select tests.as_owner();
select is(tests.balance(tests.id('hal')), (10000000 - 20000 + 200000 - 20000)::bigint,
  'spin: a 0x spin only takes the stake');
select is((select count(*)::int from public.ledger_entries
            where ref_id = :'s2'::jsonb ->> 'round_id' and entry_type = 'casino_win'), 0,
  'spin: no win entry for a 0x spin');

select tests.force_wheel_segment(tests.id('hal'), 1) as n05 \gset
select tests.authenticate_as(tests.id('hal'));
select tests.try_jsonb($$ select public.play_wheel(tests.id('hal'), 30000) $$) as s3 \gset
select tests.field_is(:'s3', 'payout', '15000', 'spin: 0.5x of 300 FCFA pays 150 FCFA');
select tests.field_is(:'s3', 'won', 'false', 'spin: getting half the stake back is not a win');
select tests.as_owner();
select is(tests.balance(tests.id('hal')), (10000000 - 20000 + 200000 - 20000 - 30000 + 15000)::bigint,
  'spin: the 0.5x spin cost half the stake');


-- --------------------------------------------------------- max win ---------

update public.casino_games set max_win_cents = 50000 where slug = 'wheel';
select tests.force_wheel_segment(tests.id('hal'), 7);
select tests.authenticate_as(tests.id('hal'));
select tests.try_jsonb($$ select public.play_wheel(tests.id('hal'), 20000) $$) as s4 \gset
select tests.field_is(:'s4', 'segment', '7', 'max win: the spin lands on 10x');
select tests.field_is(:'s4', 'payout', '50000', 'max win: 2 000 FCFA is paid at the 500 FCFA cap');
select tests.field_is(:'s4', 'capped', 'true', 'max win: the result says it was capped');
select tests.as_owner();
select is((select payout_cents from public.casino_rounds where id = (:'s4'::jsonb ->> 'round_id')::uuid), 50000::bigint,
  'max win: the round records the capped payout');
select is(tests.balance(tests.id('hal')), (10000000 - 20000 + 200000 - 20000 - 30000 + 15000 - 20000 + 50000)::bigint,
  'max win: the wallet got the capped amount');


-- ------------------------------------------------------- daily cap ---------
-- Net paid out so far: +1 800 - 200 - 150 + 300 = +1 750 FCFA (175 000 cents).

update public.casino_games set daily_payout_cap_cents = 200000 where slug = 'wheel';
select tests.authenticate_as(tests.id('hal'));
select tests.try_jsonb($$ select public.casino_get_seed_commitment(tests.id('hal')) $$) as before_cap \gset
select throws_ok($$ select public.play_wheel(tests.id('hal'), 20000) $$,
  'P0001', 'The wheel has reached its daily payout limit. Please try again later.',
  'daily cap: a spin whose best case (+300 FCFA) would pass the 2 000 FCFA cap is refused');
select tests.authenticate_as(tests.id('ivy'));
select throws_ok($$ select public.play_wheel(tests.id('ivy'), 10000) $$,
  'P0001', 'The wheel has reached its daily payout limit. Please try again later.',
  'daily cap: the cap is shared, so another player is refused too');
select tests.authenticate_as(tests.id('hal'));
select tests.try_jsonb($$ select public.casino_get_seed_commitment(tests.id('hal')) $$) as after_cap \gset
select is(:'after_cap'::jsonb ->> 'nonce', :'before_cap'::jsonb ->> 'nonce', 'daily cap: a refused spin uses no nonce');
select tests.as_owner();
select is(tests.balance(tests.id('hal')), (10000000 - 20000 + 200000 - 20000 - 30000 + 15000 - 20000 + 50000)::bigint,
  'daily cap: a refused spin takes no money');

update public.casino_rounds set created_at = now() - interval '25 hours'
 where id = (:'s1'::jsonb ->> 'round_id')::uuid;
select tests.authenticate_as(tests.id('hal'));
select lives_ok($$ select public.play_wheel(tests.id('hal'), 20000) $$,
  'daily cap: rounds older than 24 hours no longer count');
select tests.as_owner();
update public.casino_games set daily_payout_cap_cents = null, max_win_cents = null where slug = 'wheel';


-- ----------------------------------------------- the usual limits ----------

select tests.authenticate_as(tests.id('ivy'));
select throws_ok($$ select public.play_wheel(tests.id('hal'), 20000) $$,
  'P0001', 'Not authorized.', 'limits: nobody spins for someone else');
select throws_ok($$ select public.play_wheel(tests.id('ivy'), 5000) $$,
  'P0001', 'Below minimum bet.', 'limits: below the minimum bet');
select throws_ok($$ select public.play_wheel(tests.id('ivy'), 6000000) $$,
  'P0001', 'Above maximum bet.', 'limits: above the maximum bet');
select lives_ok($$ select public.set_casino_limits(tests.id('ivy'), 100000, 0) $$, 'limits: ivy sets a 1 000 FCFA daily loss limit');
select throws_ok($$ select public.play_wheel(tests.id('ivy'), 150000) $$,
  'P0001', 'This bet would exceed your daily loss limit.', 'limits: the daily loss limit applies to the wheel');
select lives_ok($$ select public.set_casino_limits(tests.id('ivy'), null, 7) $$, 'limits: ivy excludes herself for 7 days');
select throws_like($$ select public.play_wheel(tests.id('ivy'), 10000) $$,
  'You are self-excluded until%', 'limits: self-exclusion blocks the wheel');
select tests.as_owner();
select is((select count(*)::int from public.casino_rounds where user_id = tests.id('ivy')), 0,
  'limits: none of ivy''s refused spins created a round');
select is(tests.balance(tests.id('ivy')), 10000000::bigint, 'limits: and none took money');

update public.casino_games set enabled = false where slug = 'wheel';
select tests.authenticate_as(tests.id('hal'));
select throws_ok($$ select public.play_wheel(tests.id('hal'), 20000) $$,
  'P0001', 'Game not available.', 'limits: a disabled wheel does not spin');
select tests.as_owner();
update public.casino_games set enabled = true where slug = 'wheel';
update public.feature_flags set enabled = false where key = 'casino_enabled';
select tests.authenticate_as(tests.id('hal'));
select throws_ok($$ select public.play_wheel(tests.id('hal'), 20000) $$,
  'P0001', 'Casino is currently disabled.', 'limits: the casino switch stops the wheel too');
select tests.as_owner();
update public.feature_flags set enabled = true where key = 'casino_enabled';

do $$ begin perform tests.create_user('jo', '+237690011003'); end $$;
select tests.authenticate_as(tests.id('jo'));
select throws_ok($$ select public.play_wheel(tests.id('jo'), 10000) $$,
  'P0001', 'Insufficient balance.', 'limits: a spin the wallet cannot pay is refused');
select tests.as_anon();
select throws_ok($$ select public.play_wheel(tests.id('jo'), 10000) $$,
  '42501', null, 'privileges: visitors cannot spin');
select tests.as_owner();
select ok(has_function_privilege('authenticated', 'public.play_wheel(uuid, bigint)', 'execute'),
  'privileges: signed-in players can spin');


-- ------------------------------------------------------ reconciliation -----

select is_empty(
  $$ select * from tests.ledger_mismatches() $$,
  'reconciliation: every wallet equals its latest ledger balance and its ledger sum');

select * from finish();
rollback;
