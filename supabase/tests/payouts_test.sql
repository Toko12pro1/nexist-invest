-- preview_payouts / confirm_payouts (0002): one payout per date, capital back on the last cycle.
begin;
\ir _helpers.psql
select no_plan();

do $$
begin
  perform tests.create_user('alice', '+237690003001');
  perform tests.create_user('admin', '+237690003099', true);
  perform tests.fund(tests.id('alice'), 150000);   -- 1 500 FCFA
  -- 1 000 FCFA, 10 % every 7 days, 2 cycles.
  insert into public.machines (id, name, category, price_cents, rate_bps, period_days, term_cycles, max_per_user)
  values (tests.new_id('solar'), 'Test solar', 'solar', 100000, 1000, 7, 2, 1);
end $$;

select tests.authenticate_as(tests.id('alice'));
select lives_ok(
  $$ select public.buy_machine(tests.id('alice'), tests.id('solar')) $$,
  'setup: alice buys a 1 000 FCFA machine paying 10 % every 7 days for 2 cycles');
select tests.as_owner();
insert into tests.ids (name, id)
select 'um', id from public.user_machines where user_id = tests.id('alice');
select is(tests.balance(tests.id('alice')), 50000::bigint, 'setup: 500 FCFA left after the purchase');
-- confirm_payouts refuses future dates (0017) and now() does not move inside the
-- test transaction: the purchase is moved 21 days back instead, so cycle 1 is
-- due 14 days ago, cycle 2 7 days ago.
update public.user_machines
   set started_at = started_at - interval '21 days', next_payout_at = next_payout_at - interval '21 days'
 where id = tests.id('um');


-- ------------------------------------------------------------ cycle 1 -------

select tests.authenticate_as(tests.id('admin'));
select is((select count(*)::int from public.preview_payouts(tests.day(-15))), 0,
  'preview_payouts: nothing is due before the first period ends');
select results_eq(
  $$ select user_id, user_machine_id, amount_cents, principal_cents, cycle_no, term_cycles
       from public.preview_payouts(tests.day(-14)) $$,
  $$ values (tests.id('alice'), tests.id('um'), 10000::bigint, 0::bigint, 1, 2) $$,
  'preview_payouts: cycle 1 of 2 pays 10 % (100 FCFA) and no capital');
select lives_ok($$ select public.confirm_payouts(tests.day(-14)) $$,
  'confirm_payouts: admin confirms cycle 1');
select tests.as_owner();

select is(tests.balance(tests.id('alice')), 60000::bigint,
  'confirm_payouts: 100 FCFA is credited');
select results_eq(
  $$ select amount_cents, balance_after_cents, entry_type from public.ledger_entries
      where user_id = tests.id('alice') and entry_type in ('machine_payout', 'machine_capital_return')
      order by id $$,
  $$ values (10000::bigint, 60000::bigint, 'machine_payout'::text) $$,
  'confirm_payouts: one machine_payout ledger entry');
select results_eq(
  $$ select cycles_paid, status, next_payout_at from public.user_machines where id = tests.id('um') $$,
  $$ values (1, 'active'::text, now() - interval '7 days') $$,
  'confirm_payouts: the machine moves to cycle 1 and the next payout is one period later');
select is((select total_cents from public.payout_batches where payout_date = tests.day(-14)), 10000::bigint,
  'confirm_payouts: the batch total is 100 FCFA');

-- Running the same batch twice pays once.
select tests.authenticate_as(tests.id('admin'));
select throws_ok(
  $$ select public.confirm_payouts(tests.day(-14)) $$,
  'P0001', 'Payouts for this date have already been confirmed.',
  'confirm_payouts: confirming the same date a second time is refused');
select is((select count(*)::int from public.preview_payouts(tests.day(-14))), 0,
  'preview_payouts: nothing is left to pay for that date');
select tests.as_owner();
select is(tests.balance(tests.id('alice')), 60000::bigint,
  'confirm_payouts: the second run paid nothing');
select is((select count(*)::int from public.payouts where user_machine_id = tests.id('um')), 1,
  'confirm_payouts: still one payouts row');


-- ------------------------------------------------- cycle 2 (the last) -------

select tests.authenticate_as(tests.id('admin'));
select results_eq(
  $$ select amount_cents, principal_cents, cycle_no from public.preview_payouts(tests.day(-7)) $$,
  $$ values (110000::bigint, 100000::bigint, 2) $$,
  'preview_payouts: the final cycle adds the capital back (100 + 1 000 FCFA)');
select lives_ok($$ select public.confirm_payouts(tests.day(-7)) $$,
  'confirm_payouts: admin confirms the final cycle');
select tests.as_owner();

select is(tests.balance(tests.id('alice')), 170000::bigint,
  'confirm_payouts: the final cycle credits the return and the capital (1 100 FCFA)');
select results_eq(
  $$ select amount_cents, balance_after_cents, entry_type from public.ledger_entries
      where user_id = tests.id('alice') and entry_type in ('machine_payout', 'machine_capital_return')
      order by id $$,
  $$ values (10000::bigint,  60000::bigint, 'machine_payout'::text),
            (10000::bigint,  70000::bigint, 'machine_payout'::text),
            (100000::bigint, 170000::bigint, 'machine_capital_return'::text) $$,
  'confirm_payouts: ledger shows payout, payout, then the capital return');
select results_eq(
  $$ select cycles_paid, status from public.user_machines where id = tests.id('um') $$,
  $$ values (2, 'completed'::text) $$,
  'confirm_payouts: the machine is completed after its last cycle');
select results_eq(
  $$ select amount_cents, principal_cents from public.payouts
      where user_machine_id = tests.id('um') and payout_date = tests.day(-7) $$,
  $$ values (110000::bigint, 100000::bigint) $$,
  'confirm_payouts: the payouts row records the capital it returned');


-- ------------------------------------------------- after completion ---------

select tests.authenticate_as(tests.id('admin'));
select is((select count(*)::int from public.preview_payouts(tests.day(0))), 0,
  'preview_payouts: a completed machine is never due again');
select lives_ok($$ select public.confirm_payouts(tests.day(0)) $$,
  'confirm_payouts: a date with nothing due still confirms');
select tests.as_owner();
select is(tests.balance(tests.id('alice')), 170000::bigint,
  'confirm_payouts: a completed machine pays nothing more');
select is((select total_cents from public.payout_batches where payout_date = tests.day(0)), 0::bigint,
  'confirm_payouts: the empty batch totals 0');
select is((select count(*)::int from public.audit_logs where action = 'confirm_payouts'), 3,
  'confirm_payouts: every confirmed batch is in audit_logs');


-- ---------------------------------------------------------- not admin -------

select tests.authenticate_as(tests.id('alice'));
select throws_ok($$ select * from public.preview_payouts(tests.day(28)) $$,
  'P0001', 'Not authorized.', 'preview_payouts: a non-admin is refused');
select throws_ok($$ select public.confirm_payouts(tests.day(28)) $$,
  'P0001', 'Not authorized.', 'confirm_payouts: a non-admin is refused');
select tests.as_anon();
select throws_ok($$ select public.confirm_payouts(tests.day(28)) $$,
  '42501', null, 'confirm_payouts: anonymous visitors may not call it');
select tests.as_owner();
select is((select count(*)::int from public.payout_batches where payout_date = tests.day(28)), 0,
  'confirm_payouts: the refused calls created no batch');


-- ------------------------------------------------------- reconciliation -----

select is_empty(
  $$ select * from tests.ledger_mismatches() $$,
  'reconciliation: every wallet equals its latest ledger balance and its ledger sum');

select * from finish();
rollback;
