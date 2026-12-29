-- auto_run_payouts / payouts_run / admin switch (0018): the morning job pays
-- exactly like confirm_payouts, never twice, and catches up missed days.
begin;
\ir _helpers.psql
select no_plan();

do $$
begin
  perform tests.create_user('alice', '+237690004001');
  perform tests.create_user('admin', '+237690004099', true);
  perform tests.fund(tests.id('alice'), 150000);   -- 1 500 FCFA
  -- 1 000 FCFA, 10 % every 7 days, 2 cycles.
  insert into public.machines (id, name, category, price_cents, rate_bps, period_days, term_cycles, max_per_user)
  values (tests.new_id('solar'), 'Test solar', 'solar', 100000, 1000, 7, 2, 1);
end $$;

select tests.authenticate_as(tests.id('alice'));
select lives_ok(
  $$ select public.buy_machine(tests.id('alice'), tests.id('solar')) $$,
  'setup: alice buys a 1 000 FCFA machine paying 10 % every 7 days');
select tests.as_owner();
insert into tests.ids (name, id)
select 'um', id from public.user_machines where user_id = tests.id('alice');
-- Cycle 1 falls due now: move the purchase one period back.
update public.user_machines
   set started_at = started_at - interval '7 days', next_payout_at = now() - interval '1 minute'
 where id = tests.id('um');
select is(tests.balance(tests.id('alice')), 50000::bigint, 'setup: 500 FCFA left after the purchase');


-- ------------------------------------------------------------ permissions ---

select tests.authenticate_as(tests.id('alice'));
select throws_ok($$ select public.auto_run_payouts() $$, '42501', null,
  'auto_run_payouts: a signed-in user cannot run it');
select throws_ok($$ select public.payouts_run(current_date, null) $$, '42501', null,
  'payouts_run: a signed-in user cannot call it');
select throws_ok($$ select public.admin_set_auto_payouts(false) $$, 'P0001', 'Not authorized.',
  'admin_set_auto_payouts: refused for a non-admin');
select throws_ok($$ select public.admin_run_auto_payouts() $$, 'P0001', 'Not authorized.',
  'admin_run_auto_payouts: refused for a non-admin');
select is((select count(*)::int from public.automation_settings), 0,
  'automation_settings: a non-admin reads nothing');
select tests.as_owner();


-- ------------------------------------------------------------ paused --------

select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ select public.admin_set_auto_payouts(false) $$, 'admin pauses automatic payouts');
select tests.as_owner();
select is((public.auto_run_payouts())->>'status', 'paused', 'auto_run_payouts: does nothing while paused');
select is(tests.balance(tests.id('alice')), 50000::bigint, 'paused: nothing is credited');
select is((select count(*)::int from public.payout_batches), 0, 'paused: no batch is created');


-- ------------------------------------------------ on, with a missed day ----

select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ select public.admin_set_auto_payouts(true) $$, 'admin turns automatic payouts on');
select tests.as_owner();
-- A batch three days ago: the run must cover the two days after it and today.
insert into public.payout_batches (payout_date, status) values
  ((now() at time zone 'Africa/Douala')::date - 3, 'confirmed');

select is((public.auto_run_payouts())->>'status', 'paid', 'auto_run_payouts: pays what is due');
select is(tests.balance(tests.id('alice')), 60000::bigint, 'auto_run_payouts: cycle 1 (100 FCFA) is credited once');
select is((select cardinality(last_run_dates) from public.automation_settings), 3,
  'auto_run_payouts: catches up the two missed days and today');
select is((select last_run_count from public.automation_settings), 1,
  'auto_run_payouts: one machine payout recorded');
select results_eq(
  $$ select amount_cents, balance_after_cents, entry_type from public.ledger_entries
      where user_id = tests.id('alice') and entry_type = 'machine_payout' $$,
  $$ values (10000::bigint, 60000::bigint, 'machine_payout'::text) $$,
  'auto_run_payouts: one machine_payout ledger entry');
select is((select created_by from public.payout_batches
            where payout_date = (now() at time zone 'Africa/Douala')::date), null::uuid,
  'auto_run_payouts: the batch has no admin');


-- ------------------------------------------------------------ never twice ---

select is((public.auto_run_payouts())->>'status', 'nothing_due', 'auto_run_payouts: a second run finds nothing');
select is(tests.balance(tests.id('alice')), 60000::bigint, 'second run: nothing more is credited');

select tests.authenticate_as(tests.id('admin'));
select throws_ok(
  $$ select public.confirm_payouts((now() at time zone 'Africa/Douala')::date) $$,
  'P0001', 'Payouts for this date have already been confirmed.',
  'confirm_payouts: today was already paid by the morning run');
select throws_ok(
  $$ select public.confirm_payouts((now() at time zone 'Africa/Douala')::date + 1) $$,
  'P0001', 'Payouts cannot be confirmed for a future date.',
  'confirm_payouts: still refuses a future date');
select is((public.admin_run_auto_payouts())->>'status', 'nothing_due', 'admin "Run now" works and pays nothing more');
select is((select auto_payouts_enabled from public.automation_settings), true, 'admin reads the settings');
select tests.as_owner();
select is(tests.balance(tests.id('alice')), 60000::bigint, 'still credited once');

select * from finish();
rollback;
