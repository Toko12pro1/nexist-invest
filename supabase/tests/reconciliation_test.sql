-- A busy day through every money RPC, then the books must balance for every user.
begin;
\ir _helpers.psql
select no_plan();

update public.feature_flags set enabled = true where key in ('withdrawals_enabled', 'casino_enabled');

do $$
begin
  perform tests.create_user('ann',   '+237690008001');
  perform tests.create_user('ben',   '+237690008002');
  perform tests.create_user('admin', '+237690008099', true);

  insert into public.machines (id, name, category, price_cents, rate_bps, period_days, term_cycles, max_per_user)
  values (tests.new_id('farm'), 'Test farm', 'agriculture', 300000, 200, 30, 1, 1);  -- one cycle: return + capital together
  insert into public.videos (id, title, url, duration_sec, reward_cents)
  values (tests.new_id('video'), 'Test video', 'https://example.com/video', 30, 5000);
  insert into public.tasks (id, title, reward_cents)
  values (tests.new_id('task'), 'Test task', 3000);
  insert into public.casino_games (id, slug, name, house_edge_bps, min_bet_cents, max_bet_cents, enabled)
  values
    (tests.new_id('dice'),     'test-dice',     'Test dice',     100, 10000, 5000000, true),
    (tests.new_id('coinflip'), 'test-coinflip', 'Test coinflip', 100, 10000, 5000000, true),
    (tests.new_id('roulette'), 'test-roulette', 'Test roulette', 270, 10000, 5000000, true),
    (tests.new_id('mines'),    'test-mines',    'Test mines',    100, 10000, 5000000, true);
  insert into public.deposits (id, user_id, amount_cents, method, reference)
  values (tests.new_id('dep'), tests.id('ben'), 250000, 'mtn_momo', 'MANUAL-TEST-1');
  -- Since 0017 an account needs one approved deposit before it can withdraw.
  insert into public.deposits (id, user_id, amount_cents, method, reference)
  values (tests.new_id('dep_ann'), tests.id('ann'), 100000, 'mtn_momo', 'MANUAL-TEST-2');
end $$;


-- ----------------------------------------------- admin money movements ------

select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ select public.admin_adjust_balance(tests.id('ann'), 1000000, 'Opening balance for the test') $$,
  'admin_adjust_balance: admin credits ann 10 000 FCFA with a reason');
select throws_ok($$ select public.admin_adjust_balance(tests.id('ann'), -2000000, 'Too much') $$,
  'P0001', 'Resulting balance would be negative.', 'admin_adjust_balance: cannot push a wallet below 0');
select throws_ok($$ select public.admin_adjust_balance(tests.id('ann'), 1000, '  ') $$,
  'P0001', 'Reason is required.', 'admin_adjust_balance: a reason is required');
select lives_ok($$ select public.approve_deposit(tests.id('dep')) $$,
  'approve_deposit: admin approves ben''s 2 500 FCFA manual deposit');
select throws_ok($$ select public.approve_deposit(tests.id('dep')) $$,
  'P0001', 'Deposit already reviewed.', 'approve_deposit: a deposit is approved once');
select lives_ok($$ select public.approve_deposit(tests.id('dep_ann')) $$,
  'approve_deposit: admin approves ann''s 1 000 FCFA manual deposit');

select tests.authenticate_as(tests.id('ann'));
select throws_ok($$ select public.admin_adjust_balance(tests.id('ann'), 1000000, 'I deserve it') $$,
  'P0001', 'Not authorized.', 'admin_adjust_balance: a user cannot credit herself');
select throws_ok($$ select public.approve_deposit(tests.id('dep')) $$,
  'P0001', 'Not authorized.', 'approve_deposit: a user cannot approve deposits');
select tests.as_owner();
select is(tests.balance(tests.id('ann')), 1100000::bigint, 'ann holds 11 000 FCFA');
select is(tests.balance(tests.id('ben')), 250000::bigint, 'ben holds 2 500 FCFA');


-- ------------------------------------------------------ SMS deposit ---------

select tests.authenticate_as(tests.id('ben'));
select lives_ok($$ select public.sms_open_deposit_request(tests.id('ben'), 'orange_money', 50000) $$,
  'sms: ben opens an Orange deposit request');
select tests.as_service_role();
select lives_ok($$ select public.sms_record_payment('orange_money', 'PP261225.0900.T09001', 50000, '+237690008002',
                                                   'BEN', '+237699000000', now(), 'test', 'OrangeMoney') $$,
  'sms: the forwarder posts ben''s payment');
select tests.as_owner();


-- ------------------------------------------------- machine and payout -------

select tests.authenticate_as(tests.id('ann'));
select lives_ok($$ select public.buy_machine(tests.id('ann'), tests.id('farm')) $$, 'machine: ann buys a 3 000 FCFA farm stake');
select tests.as_owner();
-- confirm_payouts refuses future dates (0017) and now() does not move inside
-- the test transaction: move the stake's 30 days back instead.
update public.user_machines
   set started_at = started_at - interval '30 days', next_payout_at = next_payout_at - interval '30 days'
 where user_id = tests.id('ann');
select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ select public.confirm_payouts((now() at time zone 'Africa/Douala')::date) $$,
  'machine: admin confirms today''s payouts');
select tests.as_owner();
select results_eq(
  $$ select entry_type, amount_cents from public.ledger_entries
      where user_id = tests.id('ann') and ref_type = 'user_machines' order by id $$,
  $$ values ('machine_payout'::text, 6000::bigint), ('machine_capital_return'::text, 300000::bigint) $$,
  'machine: a one-cycle machine pays 2 % (60 FCFA) and returns the capital in the same batch');


-- ------------------------------------------------- withdrawal, rejected -----

select tests.authenticate_as(tests.id('ann'));
select lives_ok($$ select public.request_withdrawal(tests.id('ann'), 200000, null, null, 'mtn_momo', null) $$,
  'withdrawal: ann asks for 2 000 FCFA');
select tests.as_owner();
insert into tests.ids (name, id) select 'w', id from public.withdrawals where user_id = tests.id('ann');
select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ select public.review_withdrawal(tests.id('w'), 'rejected') $$, 'withdrawal: admin rejects it');
select tests.as_owner();


-- ------------------------------------------------------ video and task ------

select tests.authenticate_as(tests.id('ann'));
select lives_ok($$ select public.start_video_view(tests.id('ann'), tests.id('video')) $$, 'video: ann starts the 30-second video');
select tests.as_owner();
-- now() does not move inside the test transaction: move her start back instead.
update public.video_watch_sessions set started_at = now() - interval '30 seconds' where user_id = tests.id('ann');
select tests.authenticate_as(tests.id('ann'));
select lives_ok($$ select public.claim_video_reward(tests.id('ann'), tests.id('video')) $$, 'video: ann claims a 50 FCFA reward');
select throws_ok($$ select public.claim_video_reward(tests.id('ann'), tests.id('video')) $$,
  'P0001', 'Already claimed.', 'video: the reward is paid once');
select tests.authenticate_as(tests.id('ben'));
select lives_ok($$ select public.complete_task(tests.id('ben'), tests.id('task')) $$, 'task: ben completes a 30 FCFA task');
select throws_ok($$ select public.complete_task(tests.id('ben'), tests.id('task')) $$,
  'P0001', 'Already completed.', 'task: the reward is paid once');
select throws_ok($$ select public.complete_task(tests.id('ann'), tests.id('task')) $$,
  'P0001', 'Not authorized.', 'task: nobody completes a task for someone else');
select tests.as_owner();


-- ------------------------------------------------------------ casino --------

select tests.authenticate_as(tests.id('ann'));
select lives_ok($$ select public.play_dice(tests.id('ann'), tests.id('dice'), 20000, 'seed-a', 50, true) $$, 'casino: dice');
select lives_ok($$ select public.play_coinflip(tests.id('ann'), tests.id('coinflip'), 20000, 'seed-b', 'heads') $$, 'casino: coin flip');
select lives_ok($$ select public.play_roulette(tests.id('ann'), tests.id('roulette'), 20000, 'seed-c', 'number', 17) $$, 'casino: roulette');
select lives_ok($$ select public.start_mines(tests.id('ann'), tests.id('mines'), 20000, 'seed-d', 3) $$, 'casino: mines starts');
select throws_ok($$ select public.start_mines(tests.id('ann'), tests.id('mines'), 20000, 'seed-e', 3) $$,
  'P0001', 'Finish your current Mines game first.', 'casino: one Mines game at a time');
select is(
  (select (public.get_active_mines_round(tests.id('ann')) -> 'mine_positions') is null),
  true, 'casino: resuming a Mines game never reveals where the mines are');
select tests.as_owner();

insert into tests.ids (name, id)
select 'round', id from public.casino_rounds
 where user_id = tests.id('ann') and result ->> 'game_type' = 'mines';
select t as safe_tile
  from generate_series(0, 24) as t
 where not ((select result -> 'mine_positions' from public.casino_rounds where id = tests.id('round')) @> to_jsonb(t))
 order by t
 limit 1 \gset

select tests.authenticate_as(tests.id('ann'));
select throws_ok(format('select public.cashout_mines(%L, %L)', tests.id('ann'), tests.id('round')),
  'P0001', 'Reveal at least one tile first.', 'casino: cash-out needs one revealed tile');
select lives_ok(format('select public.reveal_mine_tile(%L, %L, %s)', tests.id('ann'), tests.id('round'), :safe_tile),
  'casino: ann reveals a safe tile');
select lives_ok(format('select public.cashout_mines(%L, %L)', tests.id('ann'), tests.id('round')),
  'casino: ann cashes out');
select throws_ok(format('select public.cashout_mines(%L, %L)', tests.id('ann'), tests.id('round')),
  'P0001', 'Game already ended.', 'casino: a Mines game cashes out once');
select tests.as_owner();
select results_eq(
  $$ select payout_cents, payout_cents = floor(20000 * public.mines_multiplier(3, 1, 100))
       from public.casino_rounds where id = tests.id('round') $$,
  $$ select floor(20000 * public.mines_multiplier(3, 1, 100))::bigint, true $$,
  'casino: the Mines payout is stake x multiplier for 1 safe tile out of 3 mines');


-- ------------------------------------------------------------ the books -----

select is(tests.balance(tests.id('ben')), 303000::bigint,
  'books: ben = 2 500 manual deposit + 500 SMS deposit + 30 task = 3 030 FCFA');
select is(
  tests.balance(tests.id('ann')),
  (1000000 + 100000 - 300000 + 6000 + 300000 - 200000 + 200000 + 5000
   + (select coalesce(sum(amount_cents), 0) from public.ledger_entries
       where user_id = tests.id('ann') and entry_type in ('casino_stake', 'casino_win')))::bigint,
  'books: ann = 10 000 + 1 000 deposit - 3 000 + 60 + 3 000 - 2 000 + 2 000 refunded + 50 + casino result');
select is((select count(*)::int from public.wallets where balance_cents < 0), 0, 'books: no wallet is negative');
select is(
  (select coalesce(sum(balance_cents), 0) from public.wallets),
  (select coalesce(sum(amount_cents), 0) from public.ledger_entries),
  'books: all wallets together equal all ledger entries together');
select is_empty(
  $$ select * from tests.ledger_mismatches() $$,
  'reconciliation: for every user the latest balance_after_cents equals wallets.balance_cents, and every entry matches the running total');

select * from finish();
rollback;
