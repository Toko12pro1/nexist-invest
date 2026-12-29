-- request_withdrawal per country (0011), as pgTAP.
--
-- Rules under test:
--   * a Cameroon user withdraws through a Cameroon method;
--   * a method of another country (Cote d'Ivoire) is refused, even with its
--     withdrawals switched on;
--   * a method with withdrawals switched off is refused (the 0002 check);
--   * a profile without a country counts as Cameroon;
--   * the other way round: a Cote d'Ivoire user uses a CI method, not a CM one;
--   * a refusal takes nothing from the wallet and writes nothing;
--   * the signature and grants are those of 0002, so the frontend call still fits.
begin;
\ir _helpers.psql
select no_plan();

-- Known rules, as in withdrawals_test.sql: 1 000 to 1 000 000 FCFA, fee 2.5 % + 50 FCFA, any day.
update public.feature_flags set enabled = true where key = 'withdrawals_enabled';
update public.withdrawal_rules
   set min_cents = 100000, max_cents = 100000000, fee_bps = 250, flat_fee_cents = 5000,
       lock_days = 0, kyc_threshold_cents = 0, allowed_weekdays = '{1,2,3,4,5,6,7}'
 where id = 1;

-- Cote d'Ivoire switched on, with an Orange Money method that pays out.
update public.countries set enabled = true where iso2 = 'CI';
insert into public.payment_methods (code, country_iso, operator, label, withdrawals_enabled, sort_order)
values ('orange_money_ci', 'CI', 'orange', 'Orange Money', true, 1);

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
  perform tests.create_user('cm_user', '+237690011001');
  perform tests.create_user('ci_user', '+2250700011002');
  perform tests.create_user('nophone', null);
  perform tests.deposit(tests.id('cm_user'), 1000000);   -- 10 000 FCFA
  perform tests.deposit(tests.id('ci_user'), 1000000);
  perform tests.deposit(tests.id('nophone'), 1000000);
end $$;

select is((select country_iso from public.profiles where id = tests.id('cm_user')), 'CM',
  'fixture: cm_user signed up with a +237 phone, country CM');
select is((select country_iso from public.profiles where id = tests.id('ci_user')), 'CI',
  'fixture: ci_user signed up with a +225 phone, country CI');
select is((select country_iso from public.profiles where id = tests.id('nophone')), null::text,
  'fixture: nophone has no country');
select results_eq(
  $$ select code, country_iso, withdrawals_enabled from public.payment_methods order by code $$,
  $$ values ('bank_transfer'::text, 'CM'::text, false), ('mtn_momo', 'CM', true),
            ('orange_money', 'CM', true), ('orange_money_ci', 'CI', true) $$,
  'fixture: three Cameroon methods (bank transfer pays nothing out) and one CI method that pays out');


-- ====== 1. a Cameroon user =================================================

select tests.authenticate_as(tests.id('cm_user'));
select lives_ok(
  $$ select public.request_withdrawal(tests.id('cm_user'), 400000, null, null, 'mtn_momo', null) $$,
  'CM user: withdraws 4 000 FCFA through MTN MoMo (a CM method)');
select tests.as_owner();
select results_eq(
  $$ select amount_cents, fee_cents, net_cents, payout_method, payout_account, status
       from public.withdrawals where user_id = tests.id('cm_user') $$,
  $$ values (400000::bigint, 15000::bigint, 385000::bigint, 'mtn_momo'::text, '+237690011001'::text, 'requested'::text) $$,
  'CM user: one request, fee computed server-side, paid to the registered number');
select is(tests.balance(tests.id('cm_user')), 600000::bigint,
  'CM user: the amount left the wallet');
select results_eq(
  $$ select l.amount_cents, l.balance_after_cents from public.ledger_entries l
      where l.user_id = tests.id('cm_user') and l.entry_type = 'withdrawal' $$,
  $$ values (-400000::bigint, 600000::bigint) $$,
  'CM user: one withdrawal ledger entry');

select tests.authenticate_as(tests.id('cm_user'));
select throws_ok(
  $$ select public.request_withdrawal(tests.id('cm_user'), 100000, null, null, 'orange_money_ci', '+237690011001') $$,
  'P0001', 'This payout method is not available in your country.',
  'CM user: a Cote d''Ivoire method is refused, although its withdrawals are on');
select throws_ok(
  $$ select public.request_withdrawal(tests.id('cm_user'), 100000, null, null, 'orange_money_ci', '+2250700011099') $$,
  'P0001', 'This payout method is not available in your country.',
  'CM user: still refused with a CI payout number');
select throws_ok(
  $$ select public.request_withdrawal(tests.id('cm_user'), 100000, null, null, 'bank_transfer', null) $$,
  'P0001', 'Choose how you want to receive the money.',
  'CM user: a CM method with withdrawals switched off (bank transfer) is refused');

select tests.as_owner();
update public.payment_methods set withdrawals_enabled = false where code = 'orange_money';
select tests.authenticate_as(tests.id('cm_user'));
select throws_ok(
  $$ select public.request_withdrawal(tests.id('cm_user'), 100000, null, null, 'orange_money', null) $$,
  'P0001', 'Choose how you want to receive the money.',
  'CM user: Orange Money is refused once the admin switches its withdrawals off');
select throws_ok(
  $$ select public.request_withdrawal(tests.id('cm_user'), 100000, null, null, 'nope_xx', null) $$,
  'P0001', 'Choose how you want to receive the money.',
  'CM user: an unknown method code is refused');
select tests.as_owner();
update public.payment_methods set withdrawals_enabled = true where code = 'orange_money';

select is(tests.balance(tests.id('cm_user')), 600000::bigint,
  'CM user: the refusals took nothing from the wallet');
select is((select count(*)::int from public.withdrawals where user_id = tests.id('cm_user')), 1,
  'CM user: and created no request');


-- ====== 2. a profile without a country counts as Cameroon ==================

select tests.authenticate_as(tests.id('nophone'));
select throws_ok(
  $$ select public.request_withdrawal(tests.id('nophone'), 100000, null, null, 'orange_money_ci', '+2250700011003') $$,
  'P0001', 'This payout method is not available in your country.',
  'no country: a CI method is refused');
select lives_ok(
  $$ select public.request_withdrawal(tests.id('nophone'), 100000, null, null, 'orange_money', '+237690011003') $$,
  'no country: a CM method is accepted');
select tests.as_owner();
select results_eq(
  $$ select payout_method, payout_account from public.withdrawals where user_id = tests.id('nophone') $$,
  $$ values ('orange_money'::text, '+237690011003'::text) $$,
  'no country: one request, through Orange Money, to the number given');


-- ====== 3. a Cote d'Ivoire user ============================================

select tests.authenticate_as(tests.id('ci_user'));
select throws_ok(
  $$ select public.request_withdrawal(tests.id('ci_user'), 100000, null, null, 'mtn_momo', null) $$,
  'P0001', 'This payout method is not available in your country.',
  'CI user: a Cameroon method is refused');
select lives_ok(
  $$ select public.request_withdrawal(tests.id('ci_user'), 200000, null, null, 'orange_money_ci', null) $$,
  'CI user: withdraws 2 000 FCFA through Orange Money CI');
select tests.as_owner();
select results_eq(
  $$ select amount_cents, fee_cents, payout_method, payout_account from public.withdrawals where user_id = tests.id('ci_user') $$,
  $$ values (200000::bigint, 10000::bigint, 'orange_money_ci'::text, '+2250700011002'::text) $$,
  'CI user: one request, same fee rules, paid to the registered +225 number');
select is(tests.balance(tests.id('ci_user')), 800000::bigint,
  'CI user: only the accepted request left the wallet');

update public.payment_methods set withdrawals_enabled = false where code = 'orange_money_ci';
select tests.authenticate_as(tests.id('ci_user'));
select throws_ok(
  $$ select public.request_withdrawal(tests.id('ci_user'), 100000, null, null, 'orange_money_ci', null) $$,
  'P0001', 'Choose how you want to receive the money.',
  'CI user: refused once the CI method''s withdrawals are switched off');
select tests.as_owner();
select is(tests.balance(tests.id('ci_user')), 800000::bigint,
  'CI user: that refusal took nothing either');


-- ====== 4. the function itself =============================================

select has_function('public', 'request_withdrawal', array['uuid', 'bigint', 'bigint', 'text', 'text', 'text'],
  'signature: request_withdrawal(uuid, bigint, bigint, text, text, text), as in 0002');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'request_withdrawal'), 1,
  'signature: no second overload was created');
select ok((select prosecdef from pg_proc
            where oid = 'public.request_withdrawal(uuid, bigint, bigint, text, text, text)'::regprocedure),
  'security definer, as in 0002');
select ok(has_function_privilege('authenticated', 'public.request_withdrawal(uuid, bigint, bigint, text, text, text)', 'execute')
          and not has_function_privilege('anon', 'public.request_withdrawal(uuid, bigint, bigint, text, text, text)', 'execute'),
  'privileges: signed-in users may call it, visitors may not');


-- ====== 5. the books =======================================================

select is_empty(
  $$ select * from tests.ledger_mismatches() $$,
  'reconciliation: every wallet equals its latest ledger balance and its ledger sum');

select * from finish();
rollback;
