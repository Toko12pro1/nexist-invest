-- Daily casino cashback (0021): the house keeps the share the admin set and the
-- rest goes back to the day's losing players, never more than the day's profit,
-- never twice for the same day.
begin;
\ir _helpers.psql
select no_plan();

do $$
begin
  perform tests.create_user('ana', '+237690012001');   -- lost 100 FCFA
  perform tests.create_user('ben', '+237690012002');   -- lost 150 FCFA
  perform tests.create_user('cy',  '+237690012003');   -- won 150 FCFA
  perform tests.create_user('dee', '+237690012004');   -- plays another day
  perform tests.create_user('admin', '+237690012099', true);
  perform tests.fund(tests.id('ana'), 10000000);
  perform tests.fund(tests.id('ben'), 10000000);
  perform tests.fund(tests.id('cy'), 10000000);
  perform tests.fund(tests.id('dee'), 10000000);
end $$;

-- Only the wheel row ships with the migrations; this test needs a game to hang
-- rounds on, created with the range 0021 set so the check at the end is honest.
insert into public.casino_games (slug, name, house_edge_bps, min_bet_cents, max_bet_cents, enabled)
values ('dice', 'Dice', 200, 10000, 5000000, true)
on conflict (slug) do update set min_bet_cents = 10000, max_bet_cents = 5000000;
insert into tests.ids (name, id) select 'dice', id from public.casino_games where slug = 'dice';

-- Rounds are written straight into casino_rounds: the point here is the
-- cashback arithmetic, not how a round is played (the game tests cover that).
create function tests.round(p_user uuid, p_day date, p_stake bigint, p_payout bigint, p_status text default 'done')
returns void
language sql
as $$
  insert into public.casino_rounds (user_id, game_id, stake_cents, payout_cents, server_seed_hash,
                                    client_seed, nonce, result, created_at)
  values (p_user, tests.id('dice'), p_stake, p_payout, 'hash', 'seed', 0,
          jsonb_build_object('game_type', 'mines', 'status', p_status),
          (p_day::text || ' 12:00')::timestamp at time zone 'Africa/Douala');
$$;

create function tests.cashback_of(p_user uuid)
returns bigint
language sql
stable
as $$
  select coalesce(sum(amount_cents), 0) from public.ledger_entries
   where user_id = p_user and entry_type = 'casino_cashback';
$$;

-- A day the house won 100 FCFA: ana -100, ben -150, cy +150.
select tests.round(tests.id('ana'), '2001-03-10', 20000, 10000);   -- lost 100 FCFA
select tests.round(tests.id('ben'), '2001-03-10', 30000, 15000);   -- lost 150 FCFA
select tests.round(tests.id('cy'),  '2001-03-10', 30000, 45000);   -- won 150 FCFA


-- ------------------------------------------------------- the default --------

select is((select house_keeps_bps from public.casino_cashback_settings where id = 1), 10000,
  'default: the house keeps everything until the admin says otherwise');

select tests.try_jsonb($$ select public.casino_cashback_run('2001-03-10') $$) as d0 \gset
select tests.field_is(:'d0', 'house_profit_cents', '10000', 'default: the day''s profit is 100 FCFA');
select tests.field_is(:'d0', 'cashback_cents', '0', 'default: nothing is paid back');
select tests.field_is(:'d0', 'player_count', '0', 'default: nobody is paid');
select is(tests.cashback_of(tests.id('ana')), 0::bigint, 'default: ana got no cashback');

-- Clear the run so the same day can be used again with a share configured.
delete from public.casino_cashback_runs where run_date = '2001-03-10';


-- --------------------------------------------------- the admin's share ------

select tests.authenticate_as(tests.id('ana'));
select throws_ok($$ select public.admin_set_casino_cashback(6000) $$,
  'P0001', 'Not authorized.', 'share: a player cannot set the house share');
select tests.authenticate_as(tests.id('admin'));
select throws_ok($$ select public.admin_set_casino_cashback(10001) $$,
  'P0001', 'The house share must be between 0 and 100 percent.', 'share: above 100 % is refused');
select throws_ok($$ select public.admin_set_casino_cashback(-1) $$,
  'P0001', 'The house share must be between 0 and 100 percent.', 'share: below 0 % is refused');
select throws_ok($$ select public.admin_set_casino_cashback(null) $$,
  'P0001', 'The house share must be between 0 and 100 percent.', 'share: an empty share is refused');
select lives_ok($$ select public.admin_set_casino_cashback(6000) $$, 'share: the admin keeps 60 % for the house');
select tests.as_owner();
select is((select house_keeps_bps from public.casino_cashback_settings where id = 1), 6000,
  'share: the new share is stored');
select is((select count(*)::int from public.audit_logs where action = 'set_casino_cashback'), 1,
  'share: the change is in the audit log');


-- --------------------------------------------------------- paying a day -----
-- Profit 100 FCFA, house keeps 60 %, so 40 FCFA (4 000 cents) go back.
-- Losses: ana 10 000, ben 15 000, total 25 000.
--   ana floor(4000 x 10000 / 25000) = 1 600
--   ben floor(4000 x 15000 / 25000) = 2 400

select tests.try_jsonb($$ select public.casino_cashback_run('2001-03-10') $$) as d1 \gset
select tests.field_is(:'d1', 'house_profit_cents', '10000', 'pay: the day made 100 FCFA');
select tests.field_is(:'d1', 'cashback_cents', '4000', 'pay: 40 FCFA of it goes back to the players');
select tests.field_is(:'d1', 'player_count', '2', 'pay: the two players who lost are paid');
select is(tests.cashback_of(tests.id('ana')), 1600::bigint, 'pay: ana gets 16 FCFA for her 100 FCFA loss');
select is(tests.cashback_of(tests.id('ben')), 2400::bigint, 'pay: ben gets 24 FCFA for his 150 FCFA loss');
select is(tests.cashback_of(tests.id('cy')), 0::bigint, 'pay: the player who won gets nothing');
select is(tests.balance(tests.id('ana')), (10000000 + 1600)::bigint, 'pay: the cashback is in ana''s wallet');
select results_eq(
  $$ select entry_type, ref_type, ref_id from public.ledger_entries
      where user_id = tests.id('ben') and entry_type = 'casino_cashback' $$,
  $$ values ('casino_cashback'::text, 'casino_cashback_runs'::text, '2001-03-10'::text) $$,
  'pay: the ledger entry points at the day that was paid');
select ok((select cashback_cents <= house_profit_cents from public.casino_cashback_runs where run_date = '2001-03-10'),
  'pay: the house never pays out more than it made that day');
select is((select count(*)::int from public.audit_logs where action = 'casino_cashback'), 1,
  'pay: the run is in the audit log');


-- ------------------------------------------------------------ paid once -----

select ok(public.casino_cashback_run('2001-03-10') is null, 'once: a day already paid returns nothing');
select is(tests.cashback_of(tests.id('ana')), 1600::bigint, 'once: and pays nothing a second time');


-- ---------------------------------------------------------- a losing day ----

select tests.round(tests.id('dee'), '2001-03-11', 20000, 60000);   -- the house lost 400 FCFA
select tests.try_jsonb($$ select public.casino_cashback_run('2001-03-11') $$) as d2 \gset
select tests.field_is(:'d2', 'house_profit_cents', '-40000', 'red day: the house lost 400 FCFA');
select tests.field_is(:'d2', 'cashback_cents', '0', 'red day: a day in the red pays no cashback');
select is(tests.cashback_of(tests.id('dee')), 0::bigint, 'red day: the winner keeps only his winnings');


-- ------------------------------------------------- an unfinished round ------
-- A Mines round still open has its stake taken and no payout yet. Counting it
-- would invent a profit the house has not made.

select tests.round(tests.id('ana'), '2001-03-12', 50000, 0, 'active');
select tests.try_jsonb($$ select public.casino_cashback_run('2001-03-12') $$) as d3 \gset
select tests.field_is(:'d3', 'house_profit_cents', '0', 'open round: an unfinished round is not profit');
select tests.field_is(:'d3', 'cashback_cents', '0', 'open round: so it pays no cashback');


-- ------------------------------------------------------- the morning run ----

select tests.round(tests.id('ana'), ((now() at time zone 'Africa/Douala')::date - 1), 20000, 0);
select tests.try_jsonb($$ select public.casino_cashback_auto() $$) as auto1 \gset
select tests.field_is(:'auto1', 'cashback_cents', '8000',
  'morning: yesterday''s 200 FCFA profit pays 80 FCFA back');
select is(tests.cashback_of(tests.id('ana')), (1600 + 8000)::bigint, 'morning: ana received it');
select tests.try_jsonb($$ select public.casino_cashback_auto() $$) as auto2 \gset
select tests.field_is(:'auto2', 'cashback_cents', '0', 'morning: running it again pays nothing');
select is((select count(*)::int from public.casino_cashback_runs
            where run_date = (now() at time zone 'Africa/Douala')::date), 0,
  'morning: today is never paid before it has ended');


-- -------------------------------------------------------- privileges --------

select tests.authenticate_as(tests.id('ana'));
select throws_ok($$ select public.casino_cashback_run('2001-03-13') $$,
  '42501', null, 'privileges: a player cannot pay a day out');
select throws_ok($$ select public.casino_cashback_auto() $$,
  '42501', null, 'privileges: a player cannot start the morning run');
select throws_ok($$ select public.admin_run_casino_cashback() $$,
  'P0001', 'Not authorized.', 'privileges: and cannot run it through the admin RPC');
select is_empty($$ select * from public.casino_cashback_settings $$,
  'privileges: a player cannot read the house share');
select is_empty($$ select * from public.casino_cashback_runs $$,
  'privileges: nor what was paid back');
select tests.authenticate_as(tests.id('admin'));
select isnt_empty($$ select * from public.casino_cashback_runs $$, 'privileges: the admin sees the runs');
select tests.as_anon();
select throws_ok($$ select public.admin_set_casino_cashback(5000) $$,
  '42501', null, 'privileges: visitors cannot touch the share');
select tests.as_owner();


-- ------------------------------------------------------- the bet range ------

select is_empty(
  $$ select slug from public.casino_games where min_bet_cents <> 10000 or max_bet_cents <> 5000000 $$,
  'bets: every game takes from 100 to 50 000 FCFA');
select ok((select max_win_cents >= 10 * max_bet_cents from public.casino_games where slug = 'wheel'),
  'bets: the wheel''s win cap still covers 10x the biggest bet');


-- ------------------------------------------------------ reconciliation ------

select is_empty(
  $$ select * from tests.ledger_mismatches() $$,
  'reconciliation: every wallet equals its latest ledger balance and its ledger sum');

select * from finish();
rollback;
