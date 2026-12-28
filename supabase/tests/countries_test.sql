-- Countries and per-country payment methods (0010), as pgTAP.
--
-- Rules under test:
--   * the 14 franc-CFA countries are seeded with the right currency; only CM is on;
--   * visitors and users see enabled countries only; only an admin changes them;
--   * sign-up sets profiles.country_iso from the dial code and is refused for a
--     phone whose country is missing or disabled (owner-made accounts without a
--     phone pass);
--   * admins add and delete payment methods; a method money went through stays;
--   * an SMS for a new method (orange_money_ci) is recorded and credited like any other;
--   * sms_payments / sms_deposit_requests.provider must be a payment_methods code.
begin;
\ir _helpers.psql
select no_plan();

do $$
begin
  perform tests.create_user('cm_user', '+237690010001');
  perform tests.create_user('admin', '+237690010099', true);
  perform tests.create_user('nophone', null);
end $$;


-- ====== 1. the seed ========================================================

select is((select count(*)::int from public.countries), 14, 'seed: the 14 franc-CFA countries');
select set_eq(
  $$ select iso2 from public.countries where currency = 'XAF' $$,
  $$ values ('CM'::text), ('GA'), ('CG'), ('TD'), ('CF'), ('GQ') $$,
  'seed: the CEMAC countries use XAF');
select set_eq(
  $$ select iso2 from public.countries where currency = 'XOF' $$,
  $$ values ('CI'::text), ('SN'), ('BJ'), ('BF'), ('ML'), ('NE'), ('TG'), ('GW') $$,
  'seed: the UEMOA countries use XOF');
select set_eq($$ select iso2 from public.countries where enabled $$, $$ values ('CM'::text) $$,
  'seed: only Cameroon is enabled');
select results_eq(
  $$ select dial_code from public.countries where iso2 in ('CM', 'CI') order by sort_order $$,
  $$ values ('237'::text), ('225') $$,
  'seed: dial codes without the +');
select is_empty($$ select iso2 from public.countries where iso2 in ('NG', 'GH', 'FR') $$,
  'seed: Nigeria, Ghana and France (not CFA) are not seeded');
select throws_ok(
  $$ insert into public.countries (iso2, name, dial_code, currency) values ('NG', 'Nigeria', '234', 'NGN') $$,
  '23514', null, 'countries: the currency is XAF or XOF');
select throws_ok(
  $$ insert into public.countries (iso2, name, dial_code, currency) values ('ng', 'Nigeria', '234', 'XOF') $$,
  '23514', null, 'countries: iso2 is two capital letters');
select throws_ok(
  $$ insert into public.countries (iso2, name, dial_code, currency) values ('ZZ', 'Nowhere', '+99', 'XOF') $$,
  '23514', null, 'countries: the dial code is digits only');


-- ====== 2. who sees and changes countries ==================================

select tests.as_anon();
select is(tests.visible_count('select * from public.countries'), 1::bigint,
  'rls: a visitor (the sign-up page) sees the enabled countries only');
do $do$ begin perform tests.try_exec($q$ update public.countries set enabled = true $q$); end $do$;
select tests.authenticate_as(tests.id('cm_user'));
select is(tests.visible_count('select * from public.countries'), 1::bigint,
  'rls: a user sees the enabled countries only');
do $do$ begin perform tests.try_exec($q$ update public.countries set enabled = true $q$); end $do$;
select tests.authenticate_as(tests.id('admin'));
select is(tests.visible_count('select * from public.countries'), 14::bigint, 'rls: an admin sees every country');
select tests.as_owner();
select set_eq($$ select iso2 from public.countries where enabled $$, $$ values ('CM'::text) $$,
  'rls: neither a visitor nor a user can switch a country on');


-- ====== 3. sign-up =========================================================

select is((select country_iso from public.profiles where id = tests.id('cm_user')), 'CM',
  'sign-up: a +237 phone gives country CM');
select is((select country_iso from public.profiles where id = tests.id('nophone')), null::text,
  'sign-up: an account without a phone (made by an admin) is let through, with no country');

select throws_ok($$ select tests.create_user('ci_early', '+2250700010001') $$,
  'P0001', 'Sign-up is not available in this country yet.',
  'sign-up: a phone from a disabled country (Cote d''Ivoire) is refused');
select throws_ok($$ select tests.create_user('us_user', '+15550100001') $$,
  'P0001', 'Sign-up is not available in this country yet.',
  'sign-up: a phone from a country that is not in the list is refused');
select is((select count(*)::int from auth.users
            where email in (tests.phone_email('+2250700010001'), tests.phone_email('+15550100001'))), 0,
  'sign-up: no auth user was created for them');
select is((select count(*)::int from public.profiles where phone in ('+2250700010001', '+15550100001')), 0,
  'sign-up: nor a profile');

-- The owner opening an account on purpose through the Admin API (app_metadata
-- can only be set with the service-role key), with the phone sign-in email.
do $$
declare
  v_id uuid := tests.new_id('ci_owner_made');
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
    tests.phone_email('+2250700010002'), '',
    now(), now(), now(),
    '{"provider":"email","providers":["email"],"country_check":"skip"}'::jsonb,
    jsonb_build_object('full_name', 'Owner made')
  );
end $$;
select is((select country_iso from public.profiles where id = tests.id('ci_owner_made')), 'CI',
  'sign-up: app_metadata.country_check = skip lets the owner open one, and the country is still set');
select is((select phone from public.profiles where id = tests.id('ci_owner_made')), '+2250700010002',
  'sign-up: the phone comes from the sign-in email');

select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ update public.countries set enabled = true where iso2 = 'CI' $$,
  'admin: switches Cote d''Ivoire on');
select tests.as_owner();
select ok((select enabled from public.countries where iso2 = 'CI'), 'admin: the change is saved');
select lives_ok($$ select tests.create_user('awa', '+2250700010003') $$,
  'sign-up: once CI is on, a +225 phone can sign up');
select is((select country_iso from public.profiles where id = tests.id('awa')), 'CI', 'sign-up: with country CI');
select tests.as_anon();
select is(tests.visible_count('select * from public.countries'), 2::bigint, 'rls: visitors now see CM and CI');
select tests.as_owner();


-- ====== 4. payment methods per country =====================================

select results_eq(
  $$ select code, country_iso, operator from public.payment_methods order by code $$,
  $$ values ('bank_transfer'::text, 'CM'::text, 'bank'::text), ('mtn_momo', 'CM', 'mtn'), ('orange_money', 'CM', 'orange') $$,
  'methods: the three 0001 methods belong to Cameroon, each with its operator');
select has_column('public', 'payment_methods', 'account_number',
  'methods: account_number (the merchant number the SMS server reads) is still there');

select tests.authenticate_as(tests.id('admin'));
select lives_ok(
  $$ insert into public.payment_methods
       (code, country_iso, operator, label, account_number, account_name, deposits_enabled, withdrawals_enabled, sort_order)
     values ('orange_money_ci', 'CI', 'orange', 'Orange Money', '+2250700099999', 'NEXIS CI', true, false, 1) $$,
  'admin: adds Orange Money for Cote d''Ivoire');
select throws_ok(
  $$ insert into public.payment_methods (code, country_iso, operator, label) values ('Orange CI', 'CI', 'orange', 'x') $$,
  '23514', null, 'methods: a code is lower-case letters, digits and _ only');
select throws_ok(
  $$ insert into public.payment_methods (code, country_iso, operator, label) values ('paypal_ci', 'CI', 'paypal', 'x') $$,
  '23514', null, 'methods: the operator must be a known one');
select throws_ok(
  $$ insert into public.payment_methods (code, country_iso, operator, label) values ('mtn_momo_xx', 'XX', 'mtn', 'x') $$,
  '23503', null, 'methods: the country must exist');
select tests.authenticate_as(tests.id('cm_user'));
select throws_ok(
  $$ insert into public.payment_methods (code, country_iso, operator, label) values ('wave_ci', 'CI', 'wave', 'Wave') $$,
  '42501', null, 'methods: a user cannot add a payment method');
select tests.as_owner();


-- ====== 5. an SMS for the new CI method ====================================

select tests.authenticate_as(tests.id('awa'));
select tests.try_jsonb(format('select public.sms_open_deposit_request(%L, %L, %s)',
                              tests.id('awa'), 'orange_money_ci', 100000)) as r \gset
select tests.as_service_role();
select tests.try_jsonb($$ select public.sms_record_payment('orange_money_ci', 'CI260101.0900.A00001', 80000,
                          '+2250700010003', 'AWA', '+2250700099999', now(), 'test SMS CI 1', 'OrangeMoney') $$) as r2 \gset
select tests.try_jsonb($$ select public.sms_record_payment('orange_money_ci', 'CI260101.0900.A00002', 30000,
                          '+2250700077777', 'STRANGER', '+2250700099999', now(), 'test SMS CI 2', 'OrangeMoney') $$) as r3 \gset
select tests.as_owner();
select tests.status_is(:'r', 'open', 'CI: awa opens a deposit request on orange_money_ci');
select tests.status_is(:'r2', 'credited', 'CI: an orange_money_ci SMS from awa''s number is credited');
select tests.field_is(:'r2', 'user_id', tests.id('awa')::text, 'CI: to awa');
select is(tests.balance(tests.id('awa')), 80000::bigint, 'CI: awa''s wallet holds the SMS amount');
select results_eq(
  $$ select d.method, d.amount_cents, d.status from public.deposits d
       join public.sms_payments p on p.deposit_id = d.id
      where p.transaction_id = 'CI260101.0900.A00001' $$,
  $$ values ('orange_money_ci'::text, 80000::bigint, 'approved'::text) $$,
  'CI: the deposit is recorded under orange_money_ci');
select tests.status_is(:'r3', 'unmatched', 'CI: an SMS from an unknown number waits for a claim');
select is((select provider from public.sms_payments where transaction_id = 'CI260101.0900.A00002'), 'orange_money_ci',
  'CI: it is stored with its method code');

update public.payment_methods set deposits_enabled = false where code = 'orange_money_ci';
select tests.authenticate_as(tests.id('awa'));
select tests.try_jsonb(format('select public.sms_open_deposit_request(%L, %L, %s)',
                              tests.id('awa'), 'orange_money_ci', 50000)) as r \gset
select tests.as_owner();
select tests.error_is(:'r', 'Deposits by this method are turned off.',
  'request: refused on a method whose deposits are switched off');
update public.payment_methods set deposits_enabled = true where code = 'orange_money_ci';


-- ====== 6. provider must be a payment_methods code =========================

select throws_ok(
  $$ insert into public.sms_payments (provider, transaction_id, amount_cents) values ('nope_xx', 'FKTEST0001', 1000) $$,
  '23503', null, 'provider FK: sms_payments refuses a code that is not in payment_methods');
select throws_ok(
  $$ insert into public.sms_deposit_requests (user_id, provider, amount_cents) values (tests.id('cm_user'), 'nope_xx', 50000) $$,
  '23503', null, 'provider FK: so does sms_deposit_requests');
select tests.as_service_role();
select tests.try_jsonb($$ select public.sms_record_payment('nope_xx', 'FKTEST0002', 1000, null, null, null,
                          now(), 'x', 'x') $$) as r \gset
select tests.try_jsonb($$ select public.sms_record_payment('bank_transfer', 'FKTEST0003', 1000, null, null, null,
                          now(), 'x', 'x') $$) as r2 \gset
select tests.as_owner();
select tests.error_is(:'r', 'Unknown provider.', 'provider: sms_record_payment refuses an unknown code');
select tests.error_is(:'r2', 'Unknown provider.', 'provider: and a bank method (there is no SMS to forward)');
select is((select count(*)::int from public.sms_payments where transaction_id like 'FKTEST%'), 0,
  'provider: none of them left a row');


-- ====== 7. deleting payment methods ========================================

do $$ begin perform tests.create_user('kofi', '+2250700010004'); end $$;
select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ insert into public.payment_methods (code, country_iso, operator, label)
                   values ('moov_money_ci', 'CI', 'moov', 'Moov Money'), ('wave_ci', 'CI', 'wave', 'Wave') $$,
  'admin: adds Moov Money and Wave for Cote d''Ivoire');
select tests.authenticate_as(tests.id('kofi'));
select tests.try_jsonb(format('select public.sms_open_deposit_request(%L, %L, %s)',
                              tests.id('kofi'), 'moov_money_ci', 50000)) as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'open', 'delete: kofi has an open request on moov_money_ci');
insert into public.withdrawals (user_id, amount_cents, fee_cents, net_cents, payout_method, payout_account)
values (tests.id('awa'), 10000, 0, 10000, 'wave_ci', '+2250700010003');

select tests.authenticate_as(tests.id('cm_user'));
do $do$ begin perform tests.try_exec($q$ delete from public.payment_methods where code = 'moov_money_ci' $q$); end $do$;
select tests.as_owner();
select is((select count(*)::int from public.payment_methods where code = 'moov_money_ci'), 1,
  'delete: a user cannot delete a payment method');

select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ delete from public.payment_methods where code = 'moov_money_ci' $$,
  'delete: an admin deletes a method no money went through');
select throws_ok($$ delete from public.payment_methods where code = 'orange_money_ci' $$,
  'P0001', 'This payment method has deposits or withdrawals. Turn it off instead of deleting it.',
  'delete: refused for a method with deposits and SMS payments');
select throws_ok($$ delete from public.payment_methods where code = 'wave_ci' $$,
  'P0001', 'This payment method has deposits or withdrawals. Turn it off instead of deleting it.',
  'delete: refused for a method with a withdrawal');
select tests.as_owner();
select is((select count(*)::int from public.payment_methods where code = 'moov_money_ci'), 0, 'delete: it is gone');
select is((select count(*)::int from public.sms_deposit_requests where user_id = tests.id('kofi')), 0,
  'delete: its leftover deposit request went with it');
select is((select count(*)::int from public.payment_methods where code in ('orange_money_ci', 'wave_ci')), 2,
  'delete: the refused methods are still there');
select ok(not has_function_privilege('anon', 'public.payment_methods_guard_delete()', 'execute')
          and not has_function_privilege('authenticated', 'public.payment_methods_guard_delete()', 'execute'),
  'privileges: the delete guard is not callable by anon or authenticated');


-- ====== 8. the books =======================================================

select is_empty(
  $$ select * from tests.ledger_mismatches() $$,
  'reconciliation: every wallet equals its latest ledger balance and its ledger sum');

select * from finish();
rollback;
