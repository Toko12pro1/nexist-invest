-- request_withdrawal / review_withdrawal (0002).
begin;
\ir _helpers.psql
select no_plan();

-- Known rules: 1 000 to 1 000 000 FCFA, fee 2.5 % + 50 FCFA, any day, no lock, no KYC gate.
update public.feature_flags set enabled = true where key = 'withdrawals_enabled';
update public.withdrawal_rules
   set min_cents = 100000, max_cents = 100000000, fee_bps = 250, flat_fee_cents = 5000,
       lock_days = 0, kyc_threshold_cents = 0, allowed_weekdays = '{1,2,3,4,5,6,7}'
 where id = 1;

-- Money in as a real (approved) deposit: since 0017 an account must have had
-- one before it can withdraw.
create function tests.deposit(p_user uuid, p_cents bigint)
returns bigint
language plpgsql
as $$
declare
  v_deposit uuid;
  v_balance bigint;
begin
  insert into public.deposits (user_id, amount_cents, method, reference, status, reviewed_at)
  values (p_user, p_cents, 'mtn_momo', 'TEST-DEP-' || gen_random_uuid(), 'approved', now())
  returning id into v_deposit;
  update public.wallets set balance_cents = balance_cents + p_cents, updated_at = now()
   where user_id = p_user returning balance_cents into v_balance;
  insert into public.ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user, p_cents, v_balance, 'deposit', 'deposits', v_deposit::text);
  return v_balance;
end;
$$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

do $$
begin
  perform tests.create_user('alice', '+237690002001');
  perform tests.create_user('bob',   '+237690002002');
  perform tests.create_user('admin', '+237690002099', true);
  perform tests.deposit(tests.id('alice'), 1000000);   -- 10 000 FCFA
  perform tests.deposit(tests.id('bob'),   1000000);
  insert into public.promo_codes (code, kind, waiver_bps, max_uses) values ('HALFFEE', 'fee_waiver', 5000, 10);
end $$;


-- ------------------------------------------------------------ request -------

select tests.authenticate_as(tests.id('alice'));
select lives_ok(
  $$ select public.request_withdrawal(tests.id('alice'), 400000, 0, null, 'mtn_momo', null) $$,
  'request_withdrawal: alice asks for 4 000 FCFA and sends a fee of 0'
);
select tests.as_owner();
insert into tests.ids (name, id)
select 'w1', id from public.withdrawals where user_id = tests.id('alice') and amount_cents = 400000;

select results_eq(
  $$ select amount_cents, fee_cents, net_cents, payout_method, payout_account, status
       from public.withdrawals where id = tests.id('w1') $$,
  $$ values (400000::bigint, 15000::bigint, 385000::bigint, 'mtn_momo'::text, '+237690002001'::text, 'requested'::text) $$,
  'request_withdrawal: the fee is computed server-side (2.5 % + 50 FCFA = 150 FCFA, the client''s 0 is ignored) and the payout goes to the registered number'
);
select is(tests.balance(tests.id('alice')), 600000::bigint,
  'request_withdrawal: the full amount, fee included, leaves the wallet at once');
select results_eq(
  $$ select amount_cents, balance_after_cents, ref_id from public.ledger_entries
      where user_id = tests.id('alice') and entry_type = 'withdrawal' $$,
  $$ values (-400000::bigint, 600000::bigint, tests.id('w1')::text) $$,
  'request_withdrawal: one withdrawal ledger entry pointing at the request'
);

-- The balance can never go below zero.
select tests.authenticate_as(tests.id('alice'));
select throws_ok(
  $$ select public.request_withdrawal(tests.id('alice'), 600001, null, null, 'mtn_momo', null) $$,
  'P0001', 'Insufficient balance.',
  'request_withdrawal: one cent more than the balance is refused'
);
select lives_ok(
  $$ select public.request_withdrawal(tests.id('alice'), 600000, 999999, null, 'orange_money', '+237655002001') $$,
  'request_withdrawal: exactly the whole balance can be withdrawn (with a forged fee of 9 999.99 FCFA)'
);
select tests.as_owner();
insert into tests.ids (name, id)
select 'w2', id from public.withdrawals where user_id = tests.id('alice') and amount_cents = 600000;

select is(tests.balance(tests.id('alice')), 0::bigint,
  'request_withdrawal: the wallet is now exactly 0, not negative');
select results_eq(
  $$ select fee_cents, net_cents, payout_method, payout_account from public.withdrawals where id = tests.id('w2') $$,
  $$ values (20000::bigint, 580000::bigint, 'orange_money'::text, '+237655002001'::text) $$,
  'request_withdrawal: fee = floor(6 000 x 2.5 %) + 50 = 200 FCFA whatever the client sent; an explicit payout number is used'
);
select throws_ok(
  $$ update public.wallets set balance_cents = -1 where user_id = tests.id('alice') $$,
  '23514', null,
  'wallets: the database itself refuses a negative balance'
);

select tests.authenticate_as(tests.id('alice'));
select throws_ok(
  $$ select public.request_withdrawal(tests.id('alice'), 100000, null, null, 'mtn_momo', null) $$,
  'P0001', 'Insufficient balance.',
  'request_withdrawal: an empty wallet cannot withdraw'
);

-- Validation, all read from withdrawal_rules / payment_methods.
select throws_ok(
  $$ select public.request_withdrawal(tests.id('alice'), 99999, null, null, 'mtn_momo', null) $$,
  'P0001', 'Below minimum withdrawal.',
  'request_withdrawal: below the minimum is refused');
select throws_ok(
  $$ select public.request_withdrawal(tests.id('alice'), 100000001, null, null, 'mtn_momo', null) $$,
  'P0001', 'Above maximum withdrawal.',
  'request_withdrawal: above the maximum is refused');
select throws_ok(
  $$ select public.request_withdrawal(tests.id('alice'), 100000, null, null, 'bank_transfer', null) $$,
  'P0001', 'Choose how you want to receive the money.',
  'request_withdrawal: a payout method with withdrawals disabled is refused');
select throws_ok(
  $$ select public.request_withdrawal(tests.id('alice'), 100000, null, null, 'mtn_momo', '690002001') $$,
  'P0001', 'Enter a valid phone number to receive the money.',
  'request_withdrawal: a payout number that is not E.164 is refused');
select throws_ok(
  $$ select public.request_withdrawal(tests.id('bob'), 100000, null, null, 'mtn_momo', null) $$,
  'P0001', 'Not authorized.',
  'request_withdrawal: a p_user_id different from auth.uid() is refused');
select tests.as_owner();
select is(tests.balance(tests.id('bob')), 1000000::bigint,
  'request_withdrawal: the other user''s wallet is untouched');

update public.feature_flags set enabled = false where key = 'withdrawals_enabled';
select tests.authenticate_as(tests.id('bob'));
select throws_ok(
  $$ select public.request_withdrawal(tests.id('bob'), 100000, null, null, 'mtn_momo', null) $$,
  'P0001', 'Withdrawals are currently disabled.',
  'request_withdrawal: the withdrawals_enabled flag is honoured');
select tests.as_owner();
update public.feature_flags set enabled = true where key = 'withdrawals_enabled';


-- ------------------------------------------------------------- review -------

select tests.authenticate_as(tests.id('alice'));
select throws_ok(
  $$ select public.review_withdrawal(tests.id('w1'), 'rejected') $$,
  'P0001', 'Not authorized.',
  'review_withdrawal: a user cannot reject (refund) their own request');

select tests.authenticate_as(tests.id('admin'));
select lives_ok(
  $$ select public.review_withdrawal(tests.id('w1'), 'rejected') $$,
  'review_withdrawal: admin rejects the 4 000 FCFA request');
select tests.as_owner();
select is(tests.balance(tests.id('alice')), 400000::bigint,
  'review_withdrawal: the rejection refunds exactly the amount taken (4 000 FCFA, fee included)');
select results_eq(
  $$ select amount_cents, balance_after_cents, ref_id from public.ledger_entries
      where user_id = tests.id('alice') and entry_type = 'withdrawal_refund' $$,
  $$ values (400000::bigint, 400000::bigint, tests.id('w1')::text) $$,
  'review_withdrawal: one withdrawal_refund ledger entry');
select is((select status from public.withdrawals where id = tests.id('w1')), 'rejected',
  'review_withdrawal: the request is marked rejected');

select tests.authenticate_as(tests.id('admin'));
select throws_ok(
  $$ select public.review_withdrawal(tests.id('w1'), 'rejected') $$,
  'P0001', 'Cannot move a rejected withdrawal to rejected.',
  'review_withdrawal: a rejected request cannot be rejected (refunded) a second time');
select throws_ok(
  $$ select public.review_withdrawal(tests.id('w1'), 'paid') $$,
  'P0001', 'Cannot move a rejected withdrawal to paid.',
  'review_withdrawal: a rejected request cannot be paid');
select tests.as_owner();
select is(tests.balance(tests.id('alice')), 400000::bigint,
  'review_withdrawal: still refunded exactly once');

-- requested -> approved -> paid, then no refund.
select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ select public.review_withdrawal(tests.id('w2'), 'approved') $$,
  'review_withdrawal: admin approves the 6 000 FCFA request');
select lives_ok($$ select public.review_withdrawal(tests.id('w2'), 'paid') $$,
  'review_withdrawal: admin marks it paid');
select throws_ok(
  $$ select public.review_withdrawal(tests.id('w2'), 'rejected') $$,
  'P0001', 'Cannot move a paid withdrawal to rejected.',
  'review_withdrawal: money already paid out can no longer be refunded');
select throws_ok(
  $$ select public.review_withdrawal(tests.id('w2'), 'cancelled') $$,
  'P0001', 'Cannot move a paid withdrawal to cancelled.',
  'review_withdrawal: an unknown status is refused');
select tests.as_owner();
select is(tests.balance(tests.id('alice')), 400000::bigint,
  'review_withdrawal: approving and paying do not touch the wallet');
select is((select status from public.withdrawals where id = tests.id('w2')), 'paid',
  'review_withdrawal: the request is marked paid');

-- requested -> approved -> rejected refunds too.
select tests.authenticate_as(tests.id('bob'));
select lives_ok(
  $$ select public.request_withdrawal(tests.id('bob'), 200000, null, null, 'mtn_momo', null) $$,
  'request_withdrawal: bob asks for 2 000 FCFA');
select tests.as_owner();
insert into tests.ids (name, id)
select 'w3', id from public.withdrawals where user_id = tests.id('bob') and amount_cents = 200000;
select is((select fee_cents from public.withdrawals where id = tests.id('w3')), 10000::bigint,
  'request_withdrawal: 2 000 FCFA costs 2.5 % + 50 = 100 FCFA');

select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ select public.review_withdrawal(tests.id('w3'), 'approved') $$,
  'review_withdrawal: admin approves bob''s request');
select lives_ok($$ select public.review_withdrawal(tests.id('w3'), 'rejected') $$,
  'review_withdrawal: then rejects it before paying');
select tests.as_owner();
select is(tests.balance(tests.id('bob')), 1000000::bigint,
  'review_withdrawal: an approved request that is rejected refunds the full amount');


-- --------------------------------------------------------- promo codes ------

select tests.authenticate_as(tests.id('bob'));
select lives_ok(
  $$ select public.request_withdrawal(tests.id('bob'), 200000, null, 'halffee', 'mtn_momo', null) $$,
  'request_withdrawal: bob uses the HALFFEE code (typed in lower case)');
select lives_ok(
  $$ select public.request_withdrawal(tests.id('bob'), 200000, null, 'HALFFEE', 'mtn_momo', null) $$,
  'request_withdrawal: and tries it a second time');
select tests.as_owner();
select results_eq(
  $$ select fee_cents, promo_id is not null from public.withdrawals
      where user_id = tests.id('bob') and id <> tests.id('w3') order by created_at, fee_cents $$,
  $$ values (5000::bigint, true), (10000::bigint, false) $$,
  'promo: the waiver halves the fee once (100 -> 50 FCFA); the second use pays the full fee');
select is((select uses from public.promo_codes where code = 'HALFFEE'), 1,
  'promo: one use is counted');
select is(tests.balance(tests.id('bob')), 600000::bigint,
  'promo: bob''s wallet is down exactly the two 2 000 FCFA requests');


-- ------------------------------------------------------- reconciliation -----

select is_empty(
  $$ select * from tests.ledger_mismatches() $$,
  'reconciliation: every wallet equals its latest ledger balance and its ledger sum');

select * from finish();
rollback;
