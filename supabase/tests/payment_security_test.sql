-- Payment security (0012), as pgTAP.
--
-- Rules under test:
--   * an SMS payment above payment_settings.sms_auto_credit_max_cents (admin
--     setting, default 200 000 FCFA) is never credited automatically, by
--     deposit request or by transaction-ID claim: it waits in 'review' until an
--     admin credits it (admin_credit_sms_payment) or rejects it;
--   * a payment from a number registered to an account can only be claimed by
--     that account, in both orders (SMS first, claim first);
--   * a pending claim for an id that has not arrived lapses after 24 hours;
--   * profiles.phone comes from the auth email <digits>@phone.nexisinvest.app,
--     never from user metadata; it is unique; other emails need
--     app_metadata.country_check = 'skip'.
begin;
\ir _helpers.psql
select no_plan();

do $$
begin
  perform tests.create_user('pat',   '+237690012001');   -- pays from his registered number
  perform tests.create_user('quin',  '+237690012002');   -- registered payer for the ownership checks
  perform tests.create_user('rae',   '+237690012003');
  perform tests.create_user('sam',   '+237690012004');
  perform tests.create_user('fro',   '+237690012005');   -- frozen later
  perform tests.create_user('admin', '+237690012099', true);
  perform tests.create_user('nopho', null);              -- owner-made, no phone
end $$;

create function tests.record_sms(p_provider text, p_txn text, p_amount bigint, p_payer text)
returns jsonb
language sql
as $$
  select tests.try_jsonb(format(
    'select public.sms_record_payment(%L, %L, %s, %L, %L, %L, now(), %L, %L)',
    p_provider, p_txn, p_amount, p_payer, 'TEST PAYER', '+237699000000',
    'test SMS ' || p_txn,
    case p_provider when 'mtn_momo' then 'MobileMoney' else 'OrangeMoney' end));
$$;

create function tests.claim(p_user text, p_txn text)
returns jsonb
language sql
as $$
  select tests.try_jsonb(format('select public.sms_claim_payment(%L, %L)', tests.id(p_user), p_txn));
$$;

create function tests.open_request(p_user text, p_provider text, p_amount bigint)
returns jsonb
language sql
as $$
  select tests.try_jsonb(format('select public.sms_open_deposit_request(%L, %L, %s)',
                                tests.id(p_user), p_provider, p_amount));
$$;

create function tests.admin_credit(p_txn text, p_user text, p_reason text default null)
returns jsonb
language sql
as $$
  select tests.try_jsonb(format('select public.admin_credit_sms_payment(%L, %L, %L)',
    (select id from public.sms_payments where transaction_id = p_txn), tests.id(p_user), p_reason));
$$;

create function tests.admin_reject(p_txn text, p_reason text)
returns jsonb
language sql
as $$
  select tests.try_jsonb(format('select public.admin_reject_sms_payment(%L, %L)',
    (select id from public.sms_payments where transaction_id = p_txn), p_reason));
$$;

-- A raw sign-up row, as Supabase Auth writes it.
create function tests.signup(p_name text, p_email text, p_meta_phone text, p_skip boolean default false)
returns uuid
language plpgsql
as $$
declare
  v_id uuid := tests.new_id(p_name);
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
    p_email, '', now(), now(), now(),
    case when p_skip then '{"provider":"email","providers":["email"],"country_check":"skip"}'::jsonb
         else '{"provider":"email","providers":["email"]}'::jsonb end,
    jsonb_build_object('phone', p_meta_phone, 'full_name', 'Test ' || p_name)
  );
  return v_id;
end;
$$;

grant execute on all functions in schema tests to anon, authenticated, service_role;


-- ====== 1. the setting =====================================================

select is((select sms_auto_credit_max_cents from public.payment_settings), 20000000::bigint,
  'setting: the automatic credit limit starts at 200 000 FCFA');

select tests.authenticate_as(tests.id('rae'));
select is(tests.visible_count('select * from public.payment_settings'), 0::bigint,
  'setting: a user cannot read it');
select tests.try_jsonb('select public.admin_set_sms_auto_credit_max(10000000)') as r \gset
select tests.as_anon();
select is(tests.visible_count('select * from public.payment_settings'), -1::bigint,
  'setting: a visitor cannot read it');
select tests.try_jsonb('select public.admin_set_sms_auto_credit_max(10000000)') as r2 \gset
select tests.authenticate_as(tests.id('admin'));
select is(tests.visible_count('select * from public.payment_settings'), 1::bigint, 'setting: an admin reads it');
select tests.try_jsonb('select public.admin_set_sms_auto_credit_max(-1)') as r3 \gset
select tests.try_jsonb('select public.admin_set_sms_auto_credit_max(10000001)') as r4 \gset
select tests.try_jsonb('select public.admin_set_sms_auto_credit_max(null)') as r5 \gset
select tests.as_owner();
select tests.error_is(:'r', 'Not authorized.', 'setting: a user cannot change it');
select tests.field_is(:'r2', 'sqlstate', '42501', 'setting: a visitor may not even call the function');
select tests.error_is(:'r3', 'Enter a limit between 0 and 10 000 000 FCFA.', 'setting: a negative limit is refused');
select tests.error_is(:'r4', 'Enter a limit between 0 and 10 000 000 FCFA.', 'setting: above 10 000 000 FCFA is refused');
select tests.error_is(:'r5', 'Enter a limit between 0 and 10 000 000 FCFA.', 'setting: an empty limit is refused');
select is((select sms_auto_credit_max_cents from public.payment_settings), 20000000::bigint,
  'setting: none of that changed it');


-- ====== 2. above the limit: review, never automatic =========================

select tests.authenticate_as(tests.id('pat'));
select tests.open_request('pat', 'mtn_momo', 30000000) as r \gset
select tests.as_service_role();
select tests.record_sms('mtn_momo', 'CAP0000001', 20000100, '+237690012001') as r2 \gset
select tests.record_sms('mtn_momo', 'CAP0000002', 20000000, '+237690012001') as r3 \gset
select tests.as_owner();
select tests.status_is(:'r', 'open', 'cap: pat opens a 300 000 FCFA MTN request');
select tests.status_is(:'r2', 'review',
  'cap: 200 001 FCFA from his registered number, request open, goes to review');
select results_eq(
  $$ select status, requires_admin, matched_user_id from public.sms_payments where transaction_id = 'CAP0000001' $$,
  $$ values ('review'::text, true, null::uuid) $$,
  'cap: it is held for an admin, with no owner');
select ok((select note from public.sms_payments where transaction_id = 'CAP0000001') like 'Above the automatic credit limit of 200000 FCFA%',
  'cap: the note tells the admin why');
select tests.status_is(:'r3', 'credited', 'cap: exactly 200 000 FCFA is still credited automatically');
select is(tests.balance(tests.id('pat')), 20000000::bigint, 'cap: pat holds the 200 000 FCFA payment only');

-- Neither the owner's claim, nor a new request, nor the stale-payment job releases it.
select tests.authenticate_as(tests.id('pat'));
select tests.claim('pat', 'CAP0000001') as r \gset
select tests.open_request('pat', 'mtn_momo', 20000100) as r2 \gset
select tests.as_service_role();
select public.sms_flag_stale_payments(0) as flagged \gset
select tests.as_owner();
select tests.status_is(:'r', 'review', 'cap: pat claiming it by transaction id is told it is under review');
select is((select status from public.sms_claims where user_id = tests.id('pat') and transaction_id = 'CAP0000001'),
  'pending', 'cap: his claim is noted for the admin');
select tests.status_is(:'r2', 'open', 'cap: a new deposit request does not pick it up');
select results_eq(
  $$ select status, requires_admin from public.sms_payments where transaction_id = 'CAP0000001' $$,
  $$ values ('review'::text, true) $$,
  'cap: the stale-payment job leaves it waiting for the admin');
select is(tests.balance(tests.id('pat')), 20000000::bigint, 'cap: still nothing more credited');

-- A big payment from an unknown number: two people claim it, an admin decides.
select tests.as_service_role();
select tests.record_sms('orange_money', 'CAP0000003', 50000000, '+237655012050') as r \gset
select tests.authenticate_as(tests.id('rae'));
select tests.claim('rae', 'CAP0000003') as r2 \gset
select tests.authenticate_as(tests.id('sam'));
select tests.claim('sam', 'CAP0000003') as r3 \gset
select tests.as_owner();
select tests.status_is(:'r', 'review', 'cap: 500 000 FCFA from an unknown number goes to review');
select tests.status_is(:'r2', 'review', 'cap: rae''s claim is answered "under review"');
select tests.status_is(:'r3', 'review', 'cap: so is sam''s; neither takes the money');
select is(tests.balance(tests.id('rae')) + tests.balance(tests.id('sam')), 0::bigint,
  'cap: no wallet was credited by a claim');
select is((select count(*)::int from public.sms_claims where transaction_id = 'CAP0000003' and status = 'pending'), 2,
  'cap: the admin can see both claimants');


-- ====== 3. the admin credits or rejects =====================================

select tests.authenticate_as(tests.id('quin'));
select tests.admin_credit('CAP0000003', 'quin') as r \gset
select tests.admin_reject('CAP0000003', 'mine') as r2 \gset
select tests.authenticate_as(tests.id('admin'));
select tests.admin_credit('CAP0000003', 'rae', 'Checked on the Orange statement') as r3 \gset
select tests.admin_credit('CAP0000003', 'sam') as r4 \gset
select tests.as_owner();
select tests.error_is(:'r', 'Not authorized.', 'admin credit: a user cannot credit a payment');
select tests.error_is(:'r2', 'Not authorized.', 'admin reject: a user cannot reject one');
select tests.status_is(:'r3', 'credited', 'admin credit: the admin credits the 500 000 FCFA to rae');
select tests.field_is(:'r3', 'amount_cents', '50000000', 'admin credit: with the SMS amount');
select is(tests.balance(tests.id('rae')), 50000000::bigint, 'admin credit: rae''s wallet holds it');
select results_eq(
  $$ select d.amount_cents, d.status, d.user_id from public.deposits d
       join public.sms_payments p on p.deposit_id = d.id where p.transaction_id = 'CAP0000003' $$,
  $$ values (50000000::bigint, 'approved'::text, tests.id('rae')) $$,
  'admin credit: one approved deposit in rae''s history');
select results_eq(
  $$ select amount_cents, entry_type from public.ledger_entries where user_id = tests.id('rae') $$,
  $$ values (50000000::bigint, 'deposit'::text) $$,
  'admin credit: one deposit ledger entry');
select results_eq(
  $$ select admin_id, (after_data->>'user_id')::uuid from public.audit_logs
      where action = 'sms_payment_admin_credit'
        and target_id = (select id::text from public.sms_payments where transaction_id = 'CAP0000003') $$,
  $$ values (tests.id('admin'), tests.id('rae')) $$,
  'admin credit: written to audit_logs with the admin and the account');
select results_eq(
  $$ select user_id, status from public.sms_claims where transaction_id = 'CAP0000003' order by status $$,
  $$ values (tests.id('sam'), 'expired'::text), (tests.id('rae'), 'matched') $$,
  'admin credit: rae''s claim is matched, sam''s retired');
select tests.error_is(:'r4', 'This payment has already been credited.',
  'admin credit: the same payment cannot be credited twice');
select is(tests.balance(tests.id('sam')), 0::bigint, 'admin credit: sam got nothing');

select tests.authenticate_as(tests.id('admin'));
select tests.admin_credit('CAP0000001', 'pat') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'credited', 'admin credit: pat''s 200 001 FCFA payment is credited to him');
select is(tests.balance(tests.id('pat')), 40000100::bigint, 'admin credit: pat now holds both payments');
select results_eq(
  $$ select status, credited_amount_cents from public.sms_deposit_requests
      where user_id = tests.id('pat') and amount_cents = 20000100 $$,
  $$ values ('fulfilled'::text, 20000100::bigint) $$,
  'admin credit: it fulfils pat''s open request');

-- A forged or mistaken SMS.
select tests.as_service_role();
select tests.record_sms('mtn_momo', 'CAP0000004', 90000000, '+237655012060') as r \gset
select tests.authenticate_as(tests.id('admin'));
select tests.admin_reject('CAP0000004', '  ') as r2 \gset
select tests.admin_reject('CAP0000004', 'Not on the MTN statement') as r3 \gset
select tests.admin_credit('CAP0000004', 'rae') as r4 \gset
select tests.admin_reject('CAP0000003', 'too late') as r5 \gset
select tests.authenticate_as(tests.id('rae'));
select tests.claim('rae', 'CAP0000004') as r6 \gset
select tests.as_owner();
select tests.status_is(:'r', 'review', 'reject: a 900 000 FCFA SMS waits for the admin');
select tests.error_is(:'r2', 'Give a reason.', 'reject: a reason is required');
select tests.status_is(:'r3', 'rejected', 'reject: the admin rejects it');
select tests.error_is(:'r4', 'This payment was rejected and cannot be credited.',
  'reject: a rejected payment can no longer be credited');
select tests.error_is(:'r5', 'Only a payment that is still waiting can be rejected.',
  'reject: a credited payment cannot be rejected');
select tests.error_is(:'r6', 'This transaction has already been used.', 'reject: nor claimed');
select is((select count(*)::int from public.audit_logs where action = 'sms_payment_admin_reject'), 1,
  'reject: written to audit_logs');

-- Frozen accounts are not credited by hand either.
select tests.as_service_role();
select tests.record_sms('mtn_momo', 'CAP0000005', 30000000, '+237655012070') as r \gset
select tests.as_owner();
update public.profiles set frozen = true where id = tests.id('fro');
select tests.authenticate_as(tests.id('admin'));
select tests.admin_credit('CAP0000005', 'fro') as r2 \gset
select tests.as_owner();
select tests.error_is(:'r2', 'This account is frozen. Unfreeze it before crediting.',
  'admin credit: refused for a frozen account');
select is((select status from public.sms_payments where transaction_id = 'CAP0000005'), 'review',
  'admin credit: the payment keeps waiting');

-- The admin lowers the limit to 1 000 FCFA.
select tests.authenticate_as(tests.id('admin'));
select tests.try_jsonb('select public.admin_set_sms_auto_credit_max(1000)') as r \gset
select tests.as_service_role();
select tests.record_sms('orange_money', 'CAP0000006', 100100, '+237655012080') as r2 \gset
select tests.as_owner();
select tests.field_is(:'r', 'sms_auto_credit_max_cents', '100000', 'setting: the admin sets 1 000 FCFA');
select is((select sms_auto_credit_max_cents from public.payment_settings), 100000::bigint, 'setting: it is saved');
select is((select count(*)::int from public.audit_logs where action = 'set_sms_auto_credit_max'
             and admin_id = tests.id('admin') and (after_data->>'sms_auto_credit_max_cents')::bigint = 100000), 1,
  'setting: the change is written to audit_logs');
select tests.status_is(:'r2', 'review', 'setting: a 1 001 FCFA payment now waits for the admin');
select tests.authenticate_as(tests.id('admin'));
select tests.try_jsonb('select public.admin_set_sms_auto_credit_max(200000)') as r \gset
select tests.as_owner();
select tests.field_is(:'r', 'sms_auto_credit_max_cents', '20000000', 'setting: back to 200 000 FCFA');


-- ====== 4. a registered payer's money is only theirs ========================

-- SMS first.
select tests.as_service_role();
select tests.record_sms('mtn_momo', 'OWN0000001', 50000, '+237690012002') as r \gset
select tests.authenticate_as(tests.id('rae'));
select tests.claim('rae', 'OWN0000001') as r2 \gset
select tests.authenticate_as(tests.id('quin'));
select tests.claim('quin', 'OWN0000001') as r3 \gset
select tests.as_owner();
select tests.status_is(:'r', 'unmatched', 'owner: quin pays from his registered number with no request; it waits');
select tests.error_is(:'r2', 'Not authorized: this payment was sent from a number registered to another account.',
  'owner: rae, who knows the transaction id, cannot claim quin''s payment');
select tests.status_is(:'r3', 'credited', 'owner: quin claims it');
select is(tests.balance(tests.id('quin')), 50000::bigint, 'owner: quin is credited');
select is(tests.balance(tests.id('rae')), 50000000::bigint, 'owner: rae got nothing more');

-- Claim first.
select tests.authenticate_as(tests.id('sam'));
select tests.claim('sam', 'OWN0000002') as r \gset
select tests.as_service_role();
select tests.record_sms('mtn_momo', 'OWN0000002', 60000, '+237690012002') as r2 \gset
select tests.authenticate_as(tests.id('sam'));
select tests.claim('sam', 'OWN0000002') as r3 \gset
select tests.authenticate_as(tests.id('quin'));
select tests.claim('quin', 'OWN0000002') as r4 \gset
select tests.as_owner();
select tests.status_is(:'r', 'pending', 'owner: sam claims an id before its SMS arrives');
select tests.status_is(:'r2', 'unmatched',
  'owner: the SMS comes from quin''s registered number, so sam''s earlier claim does not take it');
select tests.error_is(:'r3', 'Not authorized: this payment was sent from a number registered to another account.',
  'owner: claiming again does not help sam');
select tests.status_is(:'r4', 'credited', 'owner: quin claims it');
select is(tests.balance(tests.id('quin')), 110000::bigint, 'owner: quin holds both payments');
select is(tests.balance(tests.id('sam')), 0::bigint, 'owner: sam got nothing');
select is((select status from public.sms_claims where user_id = tests.id('sam') and transaction_id = 'OWN0000002'),
  'expired', 'owner: sam''s claim is retired');

-- The owner's own claim first still works.
select tests.authenticate_as(tests.id('quin'));
select tests.claim('quin', 'OWN0000003') as r \gset
select tests.as_service_role();
select tests.record_sms('mtn_momo', 'OWN0000003', 70000, '+237690012002') as r2 \gset
select tests.as_owner();
select tests.status_is(:'r', 'pending', 'owner: quin claims before his SMS arrives');
select tests.status_is(:'r2', 'credited', 'owner: his SMS settles his own claim');
select tests.field_is(:'r2', 'user_id', tests.id('quin')::text, 'owner: to quin');


-- ====== 5. pending claims expire after 24 hours =============================

select tests.authenticate_as(tests.id('rae'));
select tests.claim('rae', 'EXP0000001') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'pending', 'expiry: rae claims an id nobody has seen yet');
select is((select expires_at from public.sms_claims where user_id = tests.id('rae') and transaction_id = 'EXP0000001'),
  now() + interval '24 hours', 'expiry: the claim lasts 24 hours');
update public.sms_claims set expires_at = now() - interval '1 second'
 where user_id = tests.id('rae') and transaction_id = 'EXP0000001';
select tests.as_service_role();
select tests.record_sms('orange_money', 'EXP0000001', 40000, '+237655012090') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'unmatched', 'expiry: an SMS arriving after the 24 hours is not credited to the old claim');
select is(tests.balance(tests.id('rae')), 50000000::bigint, 'expiry: rae''s wallet is unchanged');

-- An expired claim no longer keeps others off the id.
select tests.authenticate_as(tests.id('sam'));
select tests.claim('sam', 'EXP0000002') as r \gset
select tests.as_owner();
update public.sms_claims set expires_at = now() - interval '1 second'
 where user_id = tests.id('sam') and transaction_id = 'EXP0000002';
select tests.authenticate_as(tests.id('rae'));
select tests.claim('rae', 'EXP0000002') as r2 \gset
select tests.as_owner();
select tests.status_is(:'r', 'pending', 'expiry: sam claims EXP0000002');
select tests.status_is(:'r2', 'pending', 'expiry: after sam''s 24 hours, rae may claim the same id');
select results_eq(
  $$ select user_id, status from public.sms_claims where transaction_id = 'EXP0000002' order by status $$,
  $$ values (tests.id('sam'), 'expired'::text), (tests.id('rae'), 'pending') $$,
  'expiry: sam''s claim is marked expired, rae''s waits');

-- The heartbeat job retires lapsed claims; claiming again starts a new 24 hours.
select tests.authenticate_as(tests.id('sam'));
select tests.claim('sam', 'EXP0000003') as r \gset
select tests.as_owner();
update public.sms_claims set expires_at = now() - interval '1 second'
 where user_id = tests.id('sam') and transaction_id = 'EXP0000003';
select tests.as_service_role();
select public.sms_flag_stale_payments(30) as flagged \gset
select tests.as_owner();
select is((select status from public.sms_claims where user_id = tests.id('sam') and transaction_id = 'EXP0000003'),
  'expired', 'expiry: sms_flag_stale_payments marks lapsed claims expired');
select tests.authenticate_as(tests.id('sam'));
select tests.claim('sam', 'EXP0000003') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'pending', 'expiry: sam can claim it again');
select results_eq(
  $$ select status, expires_at from public.sms_claims where user_id = tests.id('sam') and transaction_id = 'EXP0000003' $$,
  $$ values ('pending'::text, now() + interval '24 hours') $$,
  'expiry: with a fresh 24 hours');


-- ====== 6. sign-up: the phone comes from the auth email =====================

select lives_ok($$ select tests.signup('mia', '237690012010@phone.nexisinvest.app', '+237690012001') $$,
  'sign-up: a phone sign-up whose metadata names someone else''s number still works');
select results_eq(
  $$ select phone, country_iso from public.profiles where id = tests.id('mia') $$,
  $$ values ('+237690012010'::text, 'CM'::text) $$,
  'sign-up: the phone is taken from the email; the metadata phone is ignored');
select is((select count(*)::int from public.profiles where phone = '+237690012001'), 1,
  'sign-up: pat''s number is still on pat''s account only');

select lives_ok($$ select tests.signup('noa', '237690012011@phone.nexisinvest.app', null) $$,
  'sign-up: no metadata phone is needed');
select is((select phone from public.profiles where id = tests.id('noa')), '+237690012011',
  'sign-up: the phone still comes from the email');

select throws_ok($$ select tests.create_user('dup', '+237690012010') $$, '23505', null,
  'sign-up: a second account with the same phone number is refused');
select throws_ok($$ select tests.signup('mail', 'someone@example.com', '+237690012020') $$,
  'P0001', 'Sign up with your phone number.',
  'sign-up: any other email is refused');
select throws_ok($$ select tests.signup('short', '1234567@phone.nexisinvest.app', null) $$,
  'P0001', 'Sign up with your phone number.',
  'sign-up: a phone email with too few digits is refused');
select throws_ok($$ select tests.signup('evil', '237690012021@phone.nexisinvest.app.evil.example', null) $$,
  'P0001', 'Sign up with your phone number.',
  'sign-up: a look-alike domain is refused');
select is((select count(*)::int from public.profiles where phone in ('+237690012020', '+237690012021')), 0,
  'sign-up: none of them left a profile');

select lives_ok($$ select tests.signup('owner_made', 'owner.made@example.com', '+237690012022', true) $$,
  'sign-up: the owner may open an account with another email (app_metadata.country_check = skip)');
select results_eq(
  $$ select phone, country_iso from public.profiles where id = tests.id('owner_made') $$,
  $$ values (null::text, null::text) $$,
  'sign-up: it gets no phone, whatever the metadata says');

select throws_ok($$ update public.profiles set phone = '+237690012001' where id = tests.id('nopho') $$,
  '23505', null, 'unique: two profiles can never hold the same phone');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'profiles_phone_unique_idx'),
  'unique: profiles_phone_unique_idx exists');


-- ====== 7. privileges ======================================================

select ok(not has_function_privilege('anon', 'public.admin_credit_sms_payment(uuid, uuid, text)', 'execute')
          and not has_function_privilege('anon', 'public.admin_reject_sms_payment(uuid, text)', 'execute')
          and not has_function_privilege('anon', 'public.admin_set_sms_auto_credit_max(bigint)', 'execute'),
  'privileges: visitors cannot call the admin payment functions');
select ok(not has_function_privilege('authenticated',
            'public.sms_record_payment(text, text, bigint, text, text, text, timestamptz, text, text)', 'execute'),
  'privileges: users still cannot record a payment SMS');
select is((select pronargs::int from pg_proc where oid = 'public.sms_claim_payment(uuid, text)'::regprocedure), 2,
  'claim: still a user and a transaction id only');


-- ====== 8. the books =======================================================

select is_empty(
  $$ select p.transaction_id from public.sms_payments p join public.deposits d on d.id = p.deposit_id
      where d.amount_cents <> p.amount_cents or d.user_id <> p.matched_user_id or d.status <> 'approved' $$,
  'books: every credited payment has an approved deposit of exactly its amount, for its owner');
select is_empty(
  $$ select * from tests.ledger_mismatches() $$,
  'reconciliation: every wallet equals its latest ledger balance and its ledger sum');

select * from finish();
rollback;
