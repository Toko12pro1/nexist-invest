-- buy_machine (0002), machine categories and admin_delete_machine (0007).
begin;
\ir _helpers.psql
select no_plan();

do $$
begin
  perform tests.create_user('alice', '+237690001001');
  perform tests.create_user('bob',   '+237690001002');
  perform tests.create_user('admin', '+237690001099', true);
  perform tests.fund(tests.id('alice'), 100000);   -- 1 000 FCFA
  perform tests.fund(tests.id('bob'),   100000);

  -- Register the fixture ids first, in their own statements.
  perform tests.new_id('solar');
  perform tests.new_id('wind');
  perform tests.new_id('hydro');
  perform tests.new_id('biogas');

  insert into public.machines (id, name, category, price_cents, rate_bps, period_days, term_cycles, max_per_user)
  values
    (tests.id('solar'),  'Test solar',  'solar',     50000, 1000,  7,  2, 1),  --    500 FCFA
    (tests.id('wind'),   'Test wind',   'wind',      30000,  500,  1, 30, 3),  --    300 FCFA
    (tests.id('hydro'),  'Test hydro',  'hydro',   1000000,  800, 30, 12, 1),  -- 10 000 FCFA
    (tests.id('biogas'), 'Test biogas', 'biogas',    10000,  100,  7,  4, 1);
  update public.machines set active = false where id = tests.id('biogas');
end $$;


-- ---------------------------------------------------------------- buy -------

select tests.authenticate_as(tests.id('alice'));
select lives_ok(
  $$ select public.buy_machine(tests.id('alice'), tests.id('solar')) $$,
  'buy_machine: alice buys the 500 FCFA solar machine'
);
select tests.as_owner();

select is(tests.balance(tests.id('alice')), 50000::bigint,
  'buy_machine: the price is deducted from the wallet');
select is(
  (select count(*)::int from public.user_machines
    where user_id = tests.id('alice') and machine_id = tests.id('solar')),
  1, 'buy_machine: one user_machines row is created');
select results_eq(
  $$ select price_paid_cents, rate_bps, period_days, term_cycles, cycles_paid, status
       from public.user_machines
      where user_id = tests.id('alice') and machine_id = tests.id('solar') $$,
  $$ values (50000::bigint, 1000, 7, 2, 0, 'active'::text) $$,
  'buy_machine: the user_machine copies price, rate, period and term from the machine'
);
select is(
  (select next_payout_at from public.user_machines
    where user_id = tests.id('alice') and machine_id = tests.id('solar')),
  now() + interval '7 days',
  'buy_machine: the first payout is due one period after the purchase');
select results_eq(
  $$ select amount_cents, balance_after_cents, ref_type, ref_id
       from public.ledger_entries
      where user_id = tests.id('alice') and entry_type = 'machine_purchase' $$,
  $$ values (-50000::bigint, 50000::bigint, 'machines'::text, tests.id('solar')::text) $$,
  'buy_machine: one machine_purchase ledger entry of -500 FCFA carrying the new balance'
);

-- The client may send price, rate, period and payout date; all are ignored.
select tests.authenticate_as(tests.id('alice'));
select lives_ok(
  $$ select public.buy_machine(tests.id('alice'), tests.id('wind'), 1, 99999, 1, now()) $$,
  'buy_machine: a call with a forged price of 0.01 FCFA and a forged rate goes through'
);
select tests.as_owner();
select is(tests.balance(tests.id('alice')), 20000::bigint,
  'buy_machine: but the real price (300 FCFA) is charged, read from the database');
select results_eq(
  $$ select price_paid_cents, rate_bps, period_days
       from public.user_machines
      where user_id = tests.id('alice') and machine_id = tests.id('wind') $$,
  $$ values (30000::bigint, 500, 1) $$,
  'buy_machine: the machine''s own price, rate and period are stored, not the forged ones'
);

-- Insufficient balance.
select tests.authenticate_as(tests.id('alice'));
select throws_ok(
  $$ select public.buy_machine(tests.id('alice'), tests.id('hydro')) $$,
  'P0001', 'Insufficient balance.',
  'buy_machine: a machine dearer than the balance is refused'
);
select tests.as_owner();
select is(tests.balance(tests.id('alice')), 20000::bigint,
  'buy_machine: a refused purchase leaves the wallet untouched');
select is(
  (select count(*)::int from public.user_machines
    where user_id = tests.id('alice') and machine_id = tests.id('hydro')),
  0, 'buy_machine: a refused purchase creates no user_machine');

-- Per-user limit, inactive machine.
select tests.authenticate_as(tests.id('alice'));
select throws_ok(
  $$ select public.buy_machine(tests.id('alice'), tests.id('solar')) $$,
  'P0001', 'You already own the maximum number of this machine.',
  'buy_machine: max_per_user is enforced'
);
select throws_ok(
  $$ select public.buy_machine(tests.id('alice'), tests.id('biogas')) $$,
  'P0001', 'Machine not available.',
  'buy_machine: an inactive machine cannot be bought'
);

-- Buying for somebody else.
select throws_ok(
  $$ select public.buy_machine(tests.id('bob'), tests.id('wind')) $$,
  'P0001', 'Not authorized.',
  'buy_machine: a p_user_id different from auth.uid() is refused'
);
select tests.as_owner();
select is(tests.balance(tests.id('bob')), 100000::bigint,
  'buy_machine: the other user''s wallet is untouched');
select is((select count(*)::int from public.user_machines where user_id = tests.id('bob')), 0,
  'buy_machine: and no machine was bought in their name');

-- Frozen account.
update public.profiles set frozen = true where id = tests.id('bob');
select tests.authenticate_as(tests.id('bob'));
select throws_ok(
  $$ select public.buy_machine(tests.id('bob'), tests.id('wind')) $$,
  'P0001', 'Your account is frozen.',
  'buy_machine: a frozen account cannot buy'
);
select tests.as_owner();
update public.profiles set frozen = false where id = tests.id('bob');

-- Not signed in at all.
select tests.as_anon();
select throws_ok(
  $$ select public.buy_machine(tests.id('alice'), tests.id('wind')) $$,
  '42501', null,
  'buy_machine: anonymous visitors may not call it'
);
select tests.as_owner();


-- ----------------------------------------------------- categories (0007) ----

select lives_ok(
  $$ insert into public.machines (name, category, price_cents, rate_bps, period_days)
     values ('Test mining', 'mining', 10000, 100, 1) $$,
  '0007: category accepts mining');
select lives_ok(
  $$ insert into public.machines (name, category, price_cents, rate_bps, period_days)
     values ('Test agriculture', 'agriculture', 10000, 100, 1) $$,
  '0007: category accepts agriculture');
select lives_ok(
  $$ insert into public.machines (name, category, price_cents, rate_bps, period_days)
     values ('Test real estate', 'real_estate', 10000, 100, 1) $$,
  '0007: category accepts real_estate');
select is(
  (select count(*)::int from public.machines
    where name like 'Test %' and category in ('solar', 'wind', 'hydro', 'biogas')),
  4, '0007: the four renewable-energy categories are still accepted');
select throws_ok(
  $$ insert into public.machines (name, category, price_cents, rate_bps, period_days)
     values ('Test casino', 'casino', 10000, 100, 1) $$,
  '23514', null,
  '0007: an unknown category is rejected');
select throws_ok(
  $$ insert into public.machines (name, category, price_cents, rate_bps, period_days)
     values ('Test caps', 'Mining', 10000, 100, 1) $$,
  '23514', null,
  '0007: categories are lower-case codes ("Mining" is rejected)');
select throws_ok(
  $$ update public.machines set category = 'crypto' where id = tests.id('wind') $$,
  '23514', null,
  '0007: an existing machine cannot be moved to an unknown category');
select is(
  (select count(*)::int from pg_constraint
    where conrelid = 'public.machines'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%category%'),
  1, '0007: exactly one category check constraint is left on machines');


-- ------------------------------------------- admin_delete_machine (0007) ----

select tests.authenticate_as(tests.id('alice'));
select throws_ok(
  $$ select public.admin_delete_machine(tests.id('biogas')) $$,
  'P0001', 'Not authorized.',
  'admin_delete_machine: a non-admin is refused');
select tests.as_anon();
select throws_ok(
  $$ select public.admin_delete_machine(tests.id('biogas')) $$,
  '42501', null,
  'admin_delete_machine: anonymous visitors may not call it');

select tests.authenticate_as(tests.id('admin'));
select throws_ok(
  $$ select public.admin_delete_machine(tests.id('solar')) $$,
  'P0001', 'This machine has investors. Deactivate it instead.',
  'admin_delete_machine: a machine with an active investor is kept');
select throws_ok(
  $$ select public.admin_delete_machine(gen_random_uuid()) $$,
  'P0001', 'Machine not found.',
  'admin_delete_machine: an unknown id is reported');
select tests.as_owner();

-- A finished investment still blocks deletion (purchases, payouts, ledger point to it).
update public.user_machines set status = 'completed' where machine_id = tests.id('wind');
select tests.authenticate_as(tests.id('admin'));
select throws_ok(
  $$ select public.admin_delete_machine(tests.id('wind')) $$,
  'P0001', 'This machine has investors. Deactivate it instead.',
  'admin_delete_machine: a machine whose only investment is completed is kept too');
select lives_ok(
  $$ select public.admin_delete_machine(tests.id('biogas')) $$,
  'admin_delete_machine: an admin deletes a machine nobody bought');
select tests.as_owner();

select is((select count(*)::int from public.machines where id in (tests.id('solar'), tests.id('wind'))), 2,
  'admin_delete_machine: the machines with investors still exist');
select is((select count(*)::int from public.machines where id = tests.id('biogas')), 0,
  'admin_delete_machine: the unbought machine is gone');
select is(
  (select count(*)::int from public.audit_logs
    where action = 'delete_machine' and target_id = tests.id('biogas')::text
      and admin_id = tests.id('admin')),
  1, 'admin_delete_machine: the deletion is written to audit_logs');


-- ------------------------------------------------------- reconciliation -----

select is_empty(
  $$ select * from tests.ledger_mismatches() $$,
  'reconciliation: every wallet equals its latest ledger balance and its ledger sum');

select * from finish();
rollback;
