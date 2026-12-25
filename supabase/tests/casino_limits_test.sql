-- Responsible gambling (0005): daily loss limit, self-exclusion, 24 h cooling-off on raises.
begin;
\ir _helpers.psql
select no_plan();

update public.feature_flags set enabled = true where key = 'casino_enabled';

do $$
begin
  perform tests.create_user('carol', '+237690004001');   -- loss limit
  perform tests.create_user('dave',  '+237690004002');   -- self-exclusion
  perform tests.create_user('erin',  '+237690004003');   -- raising and lowering the limit
  perform tests.fund(tests.id('carol'), 10000000);       -- 100 000 FCFA each
  perform tests.fund(tests.id('dave'),  10000000);
  perform tests.fund(tests.id('erin'),  10000000);

  insert into public.casino_games (id, slug, name, house_edge_bps, min_bet_cents, max_bet_cents, enabled)
  values
    (tests.new_id('dice'),     'test-dice',     'Test dice',     100, 10000, 5000000, true),
    (tests.new_id('coinflip'), 'test-coinflip', 'Test coinflip', 100, 10000, 5000000, true),
    (tests.new_id('roulette'), 'test-roulette', 'Test roulette', 270, 10000, 5000000, true),
    (tests.new_id('mines'),    'test-mines',    'Test mines',    100, 10000, 5000000, true);
end $$;

-- A past casino loss, written the way a lost bet is: wallet and ledger together.
-- p_age moves it back in time, to test the rolling 24-hour window.
create function tests.record_casino_loss(p_user uuid, p_cents bigint, p_age interval default '0 seconds')
returns void
language plpgsql
as $$
declare
  v_balance bigint;
begin
  update public.wallets set balance_cents = balance_cents - p_cents where user_id = p_user
  returning balance_cents into v_balance;
  insert into public.ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id, created_at)
  values (p_user, -p_cents, v_balance, 'casino_stake', 'tests', 'simulated loss', now() - p_age);
end;
$$;


-- --------------------------------------------------- daily loss limit -------

select tests.authenticate_as(tests.id('carol'));
select tests.try_jsonb($$ select public.set_casino_limits(tests.id('carol'), 200000, 0) $$) as r \gset
select tests.field_is(:'r', 'daily_loss_limit_cents', '200000',
  'limit: a first limit of 2 000 FCFA applies immediately');
select tests.field_is(:'r', 'pending_limit_cents', null,
  'limit: nothing is left pending');

select throws_ok(
  $$ select public.play_dice(tests.id('carol'), tests.id('dice'), 250000, 'seed-1', 50, true) $$,
  'P0001', 'This bet would exceed your daily loss limit.',
  'limit: a single bet above the limit is refused');

select tests.as_owner();
select tests.record_casino_loss(tests.id('carol'), 150000);                        -- 1 500 FCFA today
select tests.record_casino_loss(tests.id('carol'), 1000000, interval '25 hours'); -- 10 000 FCFA yesterday
select tests.authenticate_as(tests.id('carol'));
select tests.try_jsonb($$ select public.get_casino_limits(tests.id('carol')) $$) as r \gset
select tests.field_is(:'r', 'net_loss_24h_cents', '150000',
  'limit: only losses from the last 24 hours count (1 500 FCFA, not 11 500)');

select throws_ok(
  $$ select public.play_dice(tests.id('carol'), tests.id('dice'), 60000, 'seed-2', 50, true) $$,
  'P0001', 'This bet would exceed your daily loss limit.',
  'limit: dice - 1 500 lost + 600 staked > 2 000 is refused');
select throws_ok(
  $$ select public.play_coinflip(tests.id('carol'), tests.id('coinflip'), 60000, 'seed-3', 'heads') $$,
  'P0001', 'This bet would exceed your daily loss limit.',
  'limit: coin flip is refused the same way');
select throws_ok(
  $$ select public.play_roulette(tests.id('carol'), tests.id('roulette'), 60000, 'seed-4', 'red', 0) $$,
  'P0001', 'This bet would exceed your daily loss limit.',
  'limit: roulette is refused the same way');
select throws_ok(
  $$ select public.start_mines(tests.id('carol'), tests.id('mines'), 60000, 'seed-5', 3) $$,
  'P0001', 'This bet would exceed your daily loss limit.',
  'limit: mines is refused the same way');
select tests.as_owner();
select is((select count(*)::int from public.casino_rounds where user_id = tests.id('carol')), 0,
  'limit: refused bets create no round');
select is(tests.balance(tests.id('carol')), 8850000::bigint,
  'limit: refused bets take no money');

select tests.authenticate_as(tests.id('carol'));
select lives_ok(
  $$ select public.play_dice(tests.id('carol'), tests.id('dice'), 50000, 'seed-6', 50, true) $$,
  'limit: a bet that reaches the limit exactly (1 500 + 500 = 2 000) is accepted');
select tests.as_owner();


-- ----------------------------------------------------- self-exclusion -------

select tests.authenticate_as(tests.id('dave'));
select tests.try_jsonb($$ select public.set_casino_limits(tests.id('dave'), null, 7) $$) as r \gset
select is((:'r'::jsonb ->> 'self_excluded_until')::timestamptz, now() + interval '7 days',
  'exclusion: 7 days of self-exclusion start now');

select throws_like(
  $$ select public.play_dice(tests.id('dave'), tests.id('dice'), 10000, 'seed-1', 50, true) $$,
  'You are self-excluded until%', 'exclusion: dice is blocked');
select throws_like(
  $$ select public.play_coinflip(tests.id('dave'), tests.id('coinflip'), 10000, 'seed-2', 'tails') $$,
  'You are self-excluded until%', 'exclusion: coin flip is blocked');
select throws_like(
  $$ select public.play_roulette(tests.id('dave'), tests.id('roulette'), 10000, 'seed-3', 'black', 0) $$,
  'You are self-excluded until%', 'exclusion: roulette is blocked');
select throws_like(
  $$ select public.start_mines(tests.id('dave'), tests.id('mines'), 10000, 'seed-4', 3) $$,
  'You are self-excluded until%', 'exclusion: mines is blocked');

select tests.try_jsonb($$ select public.set_casino_limits(tests.id('dave'), null, 30) $$) as r \gset
select is((:'r'::jsonb ->> 'self_excluded_until')::timestamptz, now() + interval '30 days',
  'exclusion: it can be extended to 30 days');
select tests.try_jsonb($$ select public.set_casino_limits(tests.id('dave'), null, 7) $$) as r \gset
select is((:'r'::jsonb ->> 'self_excluded_until')::timestamptz, now() + interval '30 days',
  'exclusion: asking for 7 days afterwards does not shorten it');
select tests.try_jsonb($$ select public.set_casino_limits(tests.id('dave'), null, 0) $$) as r \gset
select is((:'r'::jsonb ->> 'self_excluded_until')::timestamptz, now() + interval '30 days',
  'exclusion: "no change" does not lift it');
select throws_ok(
  $$ select public.set_casino_limits(tests.id('dave'), null, 5) $$,
  'P0001', 'Self-exclusion must be 7, 30 or 90 days.',
  'exclusion: only 7, 30 or 90 days are accepted');

select tests.as_owner();
select is((select count(*)::int from public.casino_rounds where user_id = tests.id('dave')), 0,
  'exclusion: no round was played while excluded');
select is(tests.balance(tests.id('dave')), 10000000::bigint,
  'exclusion: no money moved while excluded');

-- Once the period is over, play is possible again.
update public.profiles set casino_self_excluded_until = now() - interval '1 second' where id = tests.id('dave');
select tests.authenticate_as(tests.id('dave'));
select lives_ok(
  $$ select public.play_dice(tests.id('dave'), tests.id('dice'), 10000, 'seed-5', 50, true) $$,
  'exclusion: after it ends, a bet is accepted again');
select tests.as_owner();


-- ------------------------------- raising waits 24 h, lowering is immediate --

select tests.as_owner();
select tests.record_casino_loss(tests.id('erin'), 450000);   -- 4 500 FCFA lost today

select tests.authenticate_as(tests.id('erin'));
select tests.try_jsonb($$ select public.set_casino_limits(tests.id('erin'), 500000, 0) $$) as r \gset
select tests.field_is(:'r', 'daily_loss_limit_cents', '500000',
  'cooling-off: a first limit of 5 000 FCFA applies immediately');

select tests.try_jsonb($$ select public.set_casino_limits(tests.id('erin'), 800000, 0) $$) as r \gset
select tests.field_is(:'r', 'daily_loss_limit_cents', '500000',
  'cooling-off: raising to 8 000 FCFA does not apply yet');
select tests.field_is(:'r', 'pending_limit_cents', '800000',
  'cooling-off: the raise is stored as pending');
select is((:'r'::jsonb ->> 'pending_effective_at')::timestamptz, now() + interval '24 hours',
  'cooling-off: the raise takes effect in exactly 24 hours');
select throws_ok(
  $$ select public.play_dice(tests.id('erin'), tests.id('dice'), 100000, 'seed-1', 50, true) $$,
  'P0001', 'This bet would exceed your daily loss limit.',
  'cooling-off: while the raise is pending the old limit still applies (4 500 + 1 000 > 5 000)');

select tests.try_jsonb($$ select public.set_casino_limits(tests.id('erin'), 300000, 0) $$) as r \gset
select tests.field_is(:'r', 'daily_loss_limit_cents', '300000',
  'cooling-off: lowering to 3 000 FCFA applies immediately');
select tests.field_is(:'r', 'pending_limit_cents', null,
  'cooling-off: lowering cancels the pending raise');
select tests.field_is(:'r', 'pending_effective_at', null,
  'cooling-off: no pending date is left');
select throws_ok(
  $$ select public.play_dice(tests.id('erin'), tests.id('dice'), 10000, 'seed-2', 50, true) $$,
  'P0001', 'This bet would exceed your daily loss limit.',
  'cooling-off: the lowered limit binds at once');

select tests.try_jsonb($$ select public.set_casino_limits(tests.id('erin'), 900000, 0) $$) as r \gset
select tests.field_is(:'r', 'pending_limit_cents', '900000',
  'cooling-off: a new raise to 9 000 FCFA is pending');
select tests.try_jsonb($$ select public.set_casino_limits(tests.id('erin'), 300000, 0) $$) as r \gset
select tests.field_is(:'r', 'pending_limit_cents', null,
  'cooling-off: setting the current limit again cancels the pending raise');

select tests.try_jsonb($$ select public.set_casino_limits(tests.id('erin'), 900000, 0) $$) as r \gset
select tests.as_owner();
update public.profiles set casino_loss_limit_effective_at = now() - interval '1 second' where id = tests.id('erin');
select tests.authenticate_as(tests.id('erin'));
select tests.try_jsonb($$ select public.get_casino_limits(tests.id('erin')) $$) as r \gset
select tests.field_is(:'r', 'daily_loss_limit_cents', '900000',
  'cooling-off: 24 hours later the raise is in force');
select lives_ok(
  $$ select public.play_dice(tests.id('erin'), tests.id('dice'), 100000, 'seed-3', 50, true) $$,
  'cooling-off: and a bet under the new limit is accepted (4 500 + 1 000 <= 9 000)');

select tests.try_jsonb($$ select public.set_casino_limits(tests.id('erin'), 0, 0) $$) as r \gset
select tests.field_is(:'r', 'daily_loss_limit_cents', '900000',
  'cooling-off: removing the limit does not apply at once');
select tests.field_is(:'r', 'pending_limit_cents', null,
  'cooling-off: the removal is pending as "no limit"');
select is((:'r'::jsonb ->> 'pending_effective_at')::timestamptz, now() + interval '24 hours',
  'cooling-off: the removal takes effect in 24 hours');

select throws_ok(
  $$ select public.set_casino_limits(tests.id('erin'), 99999, 0) $$,
  'P0001', 'Daily loss limit must be between 1 000 and 10 000 000 FCFA.',
  'limits: below 1 000 FCFA is refused');
select throws_ok(
  $$ select public.set_casino_limits(tests.id('erin'), 1000000001, 0) $$,
  'P0001', 'Daily loss limit must be between 1 000 and 10 000 000 FCFA.',
  'limits: above 10 000 000 FCFA is refused');
select throws_ok(
  $$ select public.set_casino_limits(tests.id('carol'), 1000000000, 0) $$,
  'P0001', 'Not authorized.',
  'limits: nobody can change another user''s limits');
select throws_ok(
  $$ select public.get_casino_limits(tests.id('carol')) $$,
  'P0001', 'Not authorized.',
  'limits: nobody can read another user''s limits');
select tests.as_owner();


-- ------------------------------------------------------- reconciliation -----

select is_empty(
  $$ select * from tests.ledger_mismatches() $$,
  'reconciliation: every wallet equals its latest ledger balance and its ledger sum');

select * from finish();
rollback;
