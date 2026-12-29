-- Payment hardening (0017), as pgTAP.
--
-- Rules under test:
--   1. daily automatic credit caps, per account and site-wide, on every
--      automatic path (deposit request, claim, claim-first, request pickup);
--      admin credits do not count; the balance chain holds a credit whose
--      balance does not follow from the previous one (fees only when shown),
--      debit SMS keep the chain going, no balance = "unverified";
--      refused SMS are stored (OTP digits masked) and an admin can record one
--      as a held payment and credit it;
--   3a. no withdrawal before a first approved deposit;
--   4. money states only move forward; payouts and batches are immutable;
--   5. confirm_payouts refuses a date after today in Africa/Douala;
--   6. KYC threshold over 30 days of withdrawals;
--   7. refused claims commit their attempt row and reach the rate limit;
--   8. withdrawal days and hours are enforced in Africa/Douala time.
begin;
\ir _helpers.psql
select no_plan();

update public.feature_flags set enabled = true where key = 'withdrawals_enabled';
update public.withdrawal_rules
   set min_cents = 10000, max_cents = 100000000, fee_bps = 0, flat_fee_cents = 0,
       lock_days = 0, kyc_threshold_cents = 0, allowed_weekdays = '{1,2,3,4,5,6,7}'
 where id = 1;

do $$
begin
  perform tests.create_user('ana',   '+237690017001');
  perform tests.create_user('ben',   '+237690017002');
  perform tests.create_user('cid',   '+237690017003');
  perform tests.create_user('dee',   '+237690017004');
  perform tests.create_user('eli',   '+237690017005');
  perform tests.create_user('fay',   '+237690017006');
  perform tests.create_user('gil',   '+237690017007');
  perform tests.create_user('hal',   '+237690017008');
  perform tests.create_user('ivy',   '+237690017009');
  perform tests.create_user('wes',   '+237690017010');
  perform tests.create_user('kay',   '+237690017011');
  perform tests.create_user('sch',   '+237690017012');
  perform tests.create_user('pay',   '+237690017013');
  perform tests.create_user('rat',   '+237690017014');
  perform tests.create_user('admin', '+237690017099', true);
end $$;

-- The forwarder (service role): 9-argument call, no balance facts.
create function tests.record_sms(p_provider text, p_txn text, p_amount bigint, p_payer text)
returns jsonb
language sql
as $$
  select tests.try_jsonb(format(
    'select public.sms_record_payment(%L, %L, %s, %L, %L, %L, now(), %L, %L)',
    p_provider, p_txn, p_amount, p_payer, 'TEST PAYER', '+237699000000', 'test SMS ' || p_txn,
    case p_provider when 'mtn_momo' then 'MobileMoney' else 'OrangeMoney' end));
$$;

-- The forwarder with the balance facts (13 arguments), p_minutes_ago before now().
create function tests.record_full(p_txn text, p_amount bigint, p_payer text, p_balance bigint,
                                  p_fee bigint, p_key text, p_minutes_ago int)
returns jsonb
language sql
as $$
  select tests.try_jsonb(format(
    'select public.sms_record_payment(%L, %L, %L, %L, %L, %L, %L::timestamptz, %L, %L, %L, %L, %L, %L)',
    'mtn_momo', p_txn, p_amount, p_payer, 'TEST PAYER', null, now() - make_interval(mins => p_minutes_ago),
    'test SMS ' || p_txn, 'MobileMoney', p_balance, p_fee, null, p_key));
$$;

create function tests.message(p_kind text, p_reason text, p_txn text, p_amount bigint, p_balance bigint,
                              p_key text, p_minutes_ago int, p_body text)
returns jsonb
language sql
as $$
  select tests.try_jsonb(format(
    'select public.sms_record_message(%L, %L, %L, %L, %L, %L, %L, %L, %L, %L, %L::timestamptz, %L)',
    'mtn_momo', 'MobileMoney', 'CM', p_kind, p_reason, p_txn, p_amount, null, p_balance, p_key,
    now() - make_interval(mins => p_minutes_ago), p_body));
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

create function tests.payment(p_txn text)
returns uuid
language sql
as $$
  select id from public.sms_payments where transaction_id = p_txn;
$$;

-- Run a statement; {"status":"ok"} or the error with its hint.
create function tests.try_error(p_sql text)
returns jsonb
language plpgsql
as $$
declare
  v_message text;
  v_hint text;
  v_state text;
begin
  execute p_sql;
  return jsonb_build_object('status', 'ok');
exception when others then
  get stacked diagnostics v_message = message_text, v_hint = pg_exception_hint, v_state = returned_sqlstate;
  return jsonb_build_object('error', v_message, 'hint', nullif(v_hint, ''), 'sqlstate', v_state);
end;
$$;

create function tests.withdraw(p_user text, p_amount bigint)
returns jsonb
language sql
as $$
  select tests.try_error(format('select public.request_withdrawal(%L, %s, null, null, %L, null)',
                                tests.id(p_user), p_amount, 'mtn_momo'));
$$;

-- A real deposit: approved deposit row, wallet and ledger together.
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


-- ====== 1a. the daily caps: setting ========================================

select results_eq(
  $$ select sms_daily_account_cap_cents, sms_daily_site_cap_cents from public.payment_settings $$,
  $$ values (30000000::bigint, 200000000::bigint) $$,
  'caps: default 300 000 FCFA per account and 2 000 000 FCFA site-wide, per 24 hours');

select tests.authenticate_as(tests.id('ana'));
select tests.try_jsonb('select public.admin_set_sms_daily_caps(1000, 3000)') as r \gset
select tests.authenticate_as(tests.id('admin'));
select tests.try_jsonb('select public.admin_set_sms_daily_caps(-1, 3000)') as r2 \gset
select tests.try_jsonb('select public.admin_set_sms_daily_caps(1000, 1000000001)') as r3 \gset
select tests.try_jsonb('select public.admin_set_sms_daily_caps(1000, 3000)') as r4 \gset
select tests.as_owner();
select tests.error_is(:'r', 'Not authorized.', 'caps: a user cannot change them');
select tests.error_is(:'r2', 'Enter a per-account limit between 0 and 10 000 000 FCFA.', 'caps: a negative limit is refused');
select tests.error_is(:'r3', 'Enter a site-wide limit between 0 and 1 000 000 000 FCFA.', 'caps: an absurd site limit is refused');
select tests.field_is(:'r4', 'sms_daily_account_cap_cents', '100000', 'caps: the admin sets 1 000 FCFA per account');
select tests.field_is(:'r4', 'sms_daily_site_cap_cents', '300000', 'caps: and 3 000 FCFA site-wide');
select is((select count(*)::int from public.audit_logs where action = 'set_sms_daily_caps' and admin_id = tests.id('admin')), 1,
  'caps: the change is written to audit_logs');


-- ====== 1b. the per-account cap ============================================

-- Deposit request path: 600 FCFA credited.
select tests.authenticate_as(tests.id('ana'));
select tests.open_request('ana', 'mtn_momo', 100000) as r \gset
select tests.as_service_role();
select tests.record_sms('mtn_momo', 'CAPD0001', 60000, '+237690017001') as r2 \gset
-- Her next 500 FCFA (no request open any more): waits for a claim.
select tests.record_sms('mtn_momo', 'CAPD0002', 50000, '+237690017001') as r3 \gset
select tests.authenticate_as(tests.id('ana'));
select tests.claim('ana', 'CAPD0002') as r4 \gset
select tests.as_owner();
select tests.status_is(:'r2', 'credited', 'account cap: 600 FCFA by deposit request is credited');
select tests.status_is(:'r3', 'unmatched', 'account cap: the next SMS waits for her claim');
select tests.status_is(:'r4', 'review', 'account cap: 600 + 500 > 1 000 FCFA: her claim is answered "under review"');
select results_eq(
  $$ select status, requires_admin, review_reason, suggested_user_id, matched_user_id
       from public.sms_payments where transaction_id = 'CAPD0002' $$,
  $$ values ('review'::text, true, 'daily_account_cap'::text, tests.id('ana'), null::uuid) $$,
  'account cap: held for an admin, with the account it was matched to');
select is(tests.balance(tests.id('ana')), 60000::bigint, 'account cap: only the first payment was credited');
select is((select status from public.sms_claims where user_id = tests.id('ana') and transaction_id = 'CAPD0002'),
  'pending', 'account cap: her claim is noted for the admin');
select is((select credited_via from public.sms_payments where transaction_id = 'CAPD0001'), 'request',
  'account cap: the credited one says it came through a deposit request');

-- Request path over the account cap: 1 200 FCFA in one payment.
select tests.authenticate_as(tests.id('eli'));
select tests.open_request('eli', 'mtn_momo', 120000) as r \gset
select tests.as_service_role();
select tests.record_sms('mtn_momo', 'CAPD0006', 120000, '+237690017005') as r2 \gset
select tests.as_owner();
select tests.status_is(:'r2', 'review', 'account cap: a 1 200 FCFA payment by deposit request is held');
select is((select review_reason from public.sms_payments where transaction_id = 'CAPD0006'), 'daily_account_cap',
  'account cap: because of the per-account limit');
select is((select status from public.sms_deposit_requests where user_id = tests.id('eli')), 'open',
  'account cap: eli''s request stays open');
select is(tests.balance(tests.id('eli')), 0::bigint, 'account cap: eli is not credited');


-- ====== 1c. the site-wide cap ==============================================

-- Site total so far: 600 FCFA. ben 900 and cid 1 000 bring it to 2 500.
select tests.as_service_role();
select tests.record_sms('orange_money', 'CAPD0003', 90000, '+237655017003') as r \gset
select tests.record_sms('orange_money', 'CAPD0004', 100000, '+237655017004') as r2 \gset
select tests.record_sms('orange_money', 'CAPD0005', 60000, '+237655017005') as r3 \gset
select tests.authenticate_as(tests.id('ben'));
select tests.claim('ben', 'CAPD0003') as c1 \gset
select tests.authenticate_as(tests.id('cid'));
select tests.claim('cid', 'CAPD0004') as c2 \gset
select tests.authenticate_as(tests.id('dee'));
select tests.claim('dee', 'CAPD0005') as c3 \gset
select tests.as_owner();
select tests.status_is(:'c1', 'credited', 'site cap: ben''s 900 FCFA claim is credited (site total 1 500)');
select tests.status_is(:'c2', 'credited', 'site cap: cid''s 1 000 FCFA claim is credited (site total 2 500, his own total exactly 1 000)');
select tests.status_is(:'c3', 'review', 'site cap: dee''s 600 FCFA would pass 3 000 FCFA site-wide: under review');
select results_eq(
  $$ select status, requires_admin, review_reason from public.sms_payments where transaction_id = 'CAPD0005' $$,
  $$ values ('review'::text, true, 'daily_site_cap'::text) $$,
  'site cap: held for an admin, reason site-wide limit');
select is((select credited_via from public.sms_payments where transaction_id = 'CAPD0003'), 'claim',
  'site cap: a claimed payment says so');

-- Claim first, then the SMS.
select tests.authenticate_as(tests.id('fay'));
select tests.claim('fay', 'CAPD0007') as r \gset
select tests.as_service_role();
select tests.record_sms('orange_money', 'CAPD0007', 60000, '+237655017007') as r2 \gset
select tests.as_owner();
select tests.status_is(:'r', 'pending', 'site cap: fay claims before her SMS arrives');
select tests.status_is(:'r2', 'review', 'site cap: the SMS that would settle her claim is held instead');
select is((select review_reason from public.sms_payments where transaction_id = 'CAPD0007'), 'daily_site_cap',
  'site cap: claim-first is capped too');
select is((select status from public.sms_claims where user_id = tests.id('fay') and transaction_id = 'CAPD0007'),
  'pending', 'site cap: fay''s claim stays for the admin');

-- Paid first, request second (pickup).
select tests.as_service_role();
select tests.record_sms('mtn_momo', 'CAPD0008', 70000, '+237690017007') as r \gset
select tests.authenticate_as(tests.id('gil'));
select tests.open_request('gil', 'mtn_momo', 70000) as r2 \gset
select tests.as_owner();
select tests.status_is(:'r', 'unmatched', 'site cap: gil pays before opening a request');
select tests.status_is(:'r2', 'open', 'site cap: opening the request does not credit it');
select results_eq(
  $$ select status, review_reason, suggested_user_id from public.sms_payments where transaction_id = 'CAPD0008' $$,
  $$ values ('review'::text, 'daily_site_cap'::text, tests.id('gil')) $$,
  'site cap: the pickup is held too, with gil as the suggested account');
select is(tests.balance(tests.id('fay')) + tests.balance(tests.id('gil')) + tests.balance(tests.id('dee')), 0::bigint,
  'site cap: none of the held payments reached a wallet');

-- An admin credit does not count toward the caps.
select tests.authenticate_as(tests.id('admin'));
select tests.try_jsonb(format('select public.admin_credit_sms_payment(%L, %L, %L)',
  tests.payment('CAPD0005'), tests.id('dee'), 'Checked on the statement')) as r \gset
select tests.as_service_role();
select tests.record_sms('orange_money', 'CAPD0009', 50000, '+237655017009') as r2 \gset
select tests.authenticate_as(tests.id('hal'));
select tests.claim('hal', 'CAPD0009') as r3 \gset
select tests.as_owner();
select tests.status_is(:'r', 'credited', 'admin credit: the admin credits dee''s held payment');
select is((select credited_via from public.sms_payments where transaction_id = 'CAPD0005'), 'admin',
  'admin credit: marked as an admin credit');
select tests.status_is(:'r3', 'credited',
  'admin credit: not counted, so hal''s 500 FCFA still fits (site total exactly 3 000 FCFA)');

-- Back to the defaults for the rest of the file.
select tests.authenticate_as(tests.id('admin'));
select tests.try_jsonb('select public.admin_set_sms_daily_caps(300000, 2000000)') as r \gset
select tests.as_owner();
select tests.field_is(:'r', 'sms_daily_site_cap_cents', '200000000', 'caps: back to the defaults');


-- ====== 1d. the balance chain ==============================================

select tests.as_service_role();
select tests.record_full('CHN00001', 50000, null, 1000000, null, 'mtn_momo:dev-test:0', 60) as a \gset
select tests.record_full('CHN00002', 20000, null, 1020000, null, 'mtn_momo:dev-test:0', 50) as b \gset
select tests.as_owner();
select is((select balance_check from public.sms_payments where transaction_id = 'CHN00001'), 'no_previous',
  'chain: the first balance seen has nothing to compare with');
select tests.status_is(:'a', 'unmatched', 'chain: and waits as usual');
select is((select balance_check from public.sms_payments where transaction_id = 'CHN00002'), 'match',
  'chain: 10 000 + 200 FCFA = 10 200 FCFA: the balance adds up');

-- A forged SMS from a registered payer with an open request: not credited.
select tests.authenticate_as(tests.id('ivy'));
select tests.open_request('ivy', 'mtn_momo', 50000) as r \gset
select tests.as_service_role();
select tests.record_full('CHN00003', 30000, '+237690017009', 5000000, null, 'mtn_momo:dev-test:0', 40) as c \gset
select tests.as_owner();
select tests.status_is(:'c', 'review', 'chain: a balance that does not follow (10 200 + 300 <> 50 000) is held');
select results_eq(
  $$ select requires_admin, review_reason, balance_check, balance_expected_cents, balance_after_cents
       from public.sms_payments where transaction_id = 'CHN00003' $$,
  $$ values (true, 'balance_mismatch'::text, 'mismatch'::text, 1050000::bigint, 5000000::bigint) $$,
  'chain: held for an admin with the expected and printed balances');
select ok((select note from public.sms_payments where transaction_id = 'CHN00003') like 'Balance does not add up%',
  'chain: the note explains it');
select is(tests.balance(tests.id('ivy')), 0::bigint, 'chain: ivy''s open request did not credit it');
select tests.authenticate_as(tests.id('ivy'));
select tests.claim('ivy', 'CHN00003') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'review', 'chain: nor does her claim');

-- The admin rejects the forgery: it leaves the chain.
select tests.authenticate_as(tests.id('admin'));
select tests.try_jsonb(format('select public.admin_reject_sms_payment(%L, %L)', tests.payment('CHN00003'), 'Forged')) as r \gset
select tests.as_service_role();
-- Fees allowed for only when the SMS shows them.
select tests.record_full('CHN00004', 10000, null, 1029500, 500, 'mtn_momo:dev-test:0', 30) as d \gset
select tests.record_full('CHN00005', 10000, null, 1039000, null, 'mtn_momo:dev-test:0', 20) as e \gset
select tests.as_owner();
select tests.status_is(:'r', 'rejected', 'chain: the admin rejects the forged SMS');
select is((select balance_check from public.sms_payments where transaction_id = 'CHN00004'), 'match',
  'chain: 10 200 + 100 - 5 FCFA printed fees = 10 295 FCFA adds up (the rejected SMS is ignored)');
select is((select balance_check from public.sms_payments where transaction_id = 'CHN00005'), 'mismatch',
  'chain: a 5 FCFA difference with no fee in the SMS does not');
select tests.status_is(:'e', 'review', 'chain: so that one is held');

-- A debit SMS (the owner paying out) keeps the chain going.
select tests.as_service_role();
select tests.message('debit', 'outgoing_transfer', 'CHNOUT001', 100000, 939000, 'mtn_momo:dev-test:0', 15,
  'Vous avez transfere 1000 FCFA ... nouveau solde 9390 FCFA') as m \gset
select tests.record_full('CHN00006', 50000, null, 989000, null, 'mtn_momo:dev-test:0', 10) as f \gset
select tests.record_sms('mtn_momo', 'CHN00007', 50000, null) as g \gset
select tests.record_full('CHN00008', 50000, null, 777, null, 'mtn_momo:dev-other:1', 5) as h \gset
select tests.as_owner();
select tests.status_is(:'m', 'stored', 'debit: an outgoing transfer SMS is stored');
select is((select balance_check from public.sms_messages where transaction_id = 'CHNOUT001'), 'match',
  'debit: 10 390 - 1 000 FCFA = 9 390 FCFA adds up');
select is((select balance_check from public.sms_payments where transaction_id = 'CHN00006'), 'match',
  'chain: the next payment is checked against the debit''s balance (9 390 + 500 = 9 890 FCFA)');
select tests.status_is(:'f', 'unmatched', 'chain: and waits for its owner as usual');
select is((select balance_check from public.sms_payments where transaction_id = 'CHN00007'), 'no_balance',
  'chain: an SMS with no balance is marked unverified');
select tests.status_is(:'g', 'unmatched', 'chain: and otherwise handled as before');
select is((select balance_check from public.sms_payments where transaction_id = 'CHN00008'), 'no_previous',
  'chain: another SIM is another account');


-- ====== 1e. refused SMS are kept for the admin =============================

select tests.as_service_role();
select tests.message('rejected', 'refund_or_reversal', 'MSG00001', 5000, null, 'mtn_momo:dev-test:0', 5,
  'Remboursement de 50 FCFA. Transaction ID: MSG00001') as r \gset
select tests.message('rejected', 'refund_or_reversal', 'MSG00001', 5000, null, 'mtn_momo:dev-test:0', 5,
  'Remboursement de 50 FCFA. Transaction ID: MSG00001') as r2 \gset
select tests.message('rejected', 'otp_code', null, null, null, null, 0,
  'Votre code OTP est 482913. Ne partagez pas ce code.') as r3 \gset
select tests.message('rejected', 'unrecognised_format', null, 7000, null, null, 0, 'Some odd payment text') as r4 \gset
select tests.as_owner();
select tests.status_is(:'r', 'stored', 'messages: a refused SMS is stored');
select tests.status_is(:'r2', 'duplicate', 'messages: the phone''s retry stores it once');
select is((select raw_body from public.sms_messages where reason = 'otp_code'),
  'Votre code OTP est ****. Ne partagez pas ce code.', 'messages: OTP digits are masked');
select is((select count(*)::int from public.sms_messages where raw_body like '%482913%'), 0,
  'messages: the code is stored nowhere');

select tests.authenticate_as(tests.id('ana'));
select is(tests.visible_count('select * from public.sms_messages'), 0::bigint, 'messages: a user cannot read them');
select tests.message('rejected', 'marketing', null, null, null, null, 0, 'x') as r \gset
select tests.try_jsonb(format('select public.admin_record_sms_message_as_payment(%L, %L, %L, %s, null)',
  (select id from public.sms_messages where transaction_id = 'MSG00001'), 'mtn_momo', 'MSG00001', 50)) as r2 \gset
select tests.authenticate_as(tests.id('admin'));
select ok(tests.visible_count('select * from public.sms_messages') >= 4, 'messages: an admin reads them');
select tests.try_jsonb(format('select public.admin_record_sms_message_as_payment(%L, %L, %L, %s, %L)',
  (select id from public.sms_messages where transaction_id = 'MSG00001'), 'mtn_momo', 'MSG00001', 50, '+237655017050')) as r3 \gset
select tests.try_jsonb(format('select public.admin_record_sms_message_as_payment(%L, %L, %L, %s, null)',
  (select id from public.sms_messages where transaction_id = 'MSG00001'), 'mtn_momo', 'MSG00001', 50)) as r4 \gset
select tests.try_jsonb(format('select public.admin_record_sms_message_as_payment(%L, %L, %L, %s, null)',
  (select id from public.sms_messages where reason = 'unrecognised_format'), 'mtn_momo', 'CHN00001', 70)) as r5 \gset
select tests.as_owner();
select tests.field_is(:'r', 'sqlstate', '42501', 'messages: a user cannot store one');
select tests.error_is(:'r2', 'Not authorized.', 'messages: a user cannot record one as a payment');
select tests.status_is(:'r3', 'review', 'messages: the admin records the refund SMS as a payment');
select results_eq(
  $$ select status, requires_admin, review_reason, amount_cents, payer_msisdn
       from public.sms_payments where transaction_id = 'MSG00001' $$,
  $$ values ('review'::text, true, 'admin_recorded'::text, 5000::bigint, '+237655017050'::text) $$,
  'messages: as a payment held for an admin, with the amount the admin read');
select is((select status from public.sms_messages where transaction_id = 'MSG00001'), 'recorded',
  'messages: the message is marked recorded');
select tests.error_is(:'r4', 'This SMS has already been recorded as a payment.', 'messages: only once');
select tests.error_is(:'r5', 'This transaction ID is already recorded. Find it in the payments list.',
  'messages: never under a transaction id that already exists');

select tests.authenticate_as(tests.id('ana'));
select tests.claim('ana', 'MSG00001') as r \gset
select tests.authenticate_as(tests.id('admin'));
select tests.try_jsonb(format('select public.admin_credit_sms_payment(%L, %L, null)', tests.payment('MSG00001'), tests.id('ana'))) as r2 \gset
select tests.try_jsonb(format('select public.admin_dismiss_sms_message(%L, %L)',
  (select id from public.sms_messages where reason = 'unrecognised_format'), 'Not a payment')) as r3 \gset
select tests.try_jsonb(format('select public.admin_dismiss_sms_message(%L, null)',
  (select id from public.sms_messages where reason = 'unrecognised_format'))) as r4 \gset
select tests.as_owner();
select tests.status_is(:'r', 'review', 'messages: a customer claiming it before the admin is told it is under review');
select tests.status_is(:'r2', 'credited', 'messages: the admin then credits it');
select is(tests.balance(tests.id('ana')), 65000::bigint, 'messages: ana holds 600 + 50 FCFA');
select tests.status_is(:'r3', 'dismissed', 'messages: the admin dismisses a message that is not a payment');
select tests.error_is(:'r4', 'Only a new message can be dismissed.', 'messages: once');


-- ====== 3a. no withdrawal before a first deposit ============================

select tests.fund(tests.id('wes'), 1000000);   -- an admin adjustment, not a deposit
select tests.authenticate_as(tests.id('wes'));
select tests.withdraw('wes', 100000) as r \gset
select tests.as_owner();
select tests.error_is(:'r', 'Make a deposit before your first withdrawal.', 'deposit first: refused without a deposit');
select tests.field_is(:'r', 'hint', 'deposit_required', 'deposit first: with the hint the app translates');
select is(tests.balance(tests.id('wes')), 1000000::bigint, 'deposit first: nothing left the wallet');

insert into public.deposits (id, user_id, amount_cents, method, reference)
values (tests.new_id('wes_dep'), tests.id('wes'), 50000, 'mtn_momo', 'TEST-WES-1');
select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ select public.approve_deposit(tests.id('wes_dep')) $$, 'deposit first: the admin approves a manual deposit');
select tests.authenticate_as(tests.id('wes'));
select tests.withdraw('wes', 100000) as r \gset
select tests.authenticate_as(tests.id('ana'));
select tests.withdraw('ana', 50000) as r2 \gset
select tests.as_owner();
select tests.status_is(:'r', 'ok', 'deposit first: after an approved deposit wes can withdraw');
select tests.status_is(:'r2', 'ok', 'deposit first: so can ana, credited from an SMS');


-- ====== 6. KYC over 30 days ================================================

update public.withdrawal_rules set kyc_threshold_cents = 500000 where id = 1;
select tests.deposit(tests.id('kay'), 2000000);
select tests.authenticate_as(tests.id('kay'));
select tests.withdraw('kay', 300000) as r \gset
select tests.withdraw('kay', 250000) as r2 \gset
select tests.withdraw('kay', 150000) as r3 \gset
select tests.as_owner();
select tests.status_is(:'r', 'ok', 'kyc: 3 000 FCFA is under the 5 000 FCFA threshold');
select tests.error_is(:'r2', 'KYC verification required for this amount.',
  'kyc: 3 000 + 2 500 FCFA within 30 days reaches it');
select tests.status_is(:'r3', 'ok', 'kyc: 3 000 + 1 500 FCFA does not');

insert into tests.ids (name, id)
select 'kay_w1', id from public.withdrawals where user_id = tests.id('kay') and amount_cents = 300000;
select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ select public.review_withdrawal(tests.id('kay_w1'), 'rejected') $$, 'kyc: the admin rejects the 3 000 FCFA one');
select tests.as_owner();
insert into public.withdrawals (user_id, amount_cents, fee_cents, net_cents, payout_method, payout_account, status, created_at)
values (tests.id('kay'), 400000, 0, 400000, 'mtn_momo', '+237690017011', 'paid', now() - interval '31 days');
select tests.authenticate_as(tests.id('kay'));
select tests.withdraw('kay', 300000) as r \gset
select tests.withdraw('kay', 60000) as r2 \gset
select tests.as_owner();
select tests.status_is(:'r', 'ok', 'kyc: rejected and older-than-30-days withdrawals do not count (1 500 + 3 000)');
select tests.error_is(:'r2', 'KYC verification required for this amount.', 'kyc: 4 500 + 600 FCFA does');
update public.profiles set kyc_status = 'verified' where id = tests.id('kay');
select tests.authenticate_as(tests.id('kay'));
select tests.withdraw('kay', 60000) as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'ok', 'kyc: a verified account is not limited');
update public.withdrawal_rules set kyc_threshold_cents = 0 where id = 1;


-- ====== 8. withdrawal days and hours, Cameroon time ========================

select tests.deposit(tests.id('sch'), 1000000);
select extract(isodow from now() at time zone 'Africa/Douala')::int as douala_dow \gset
select case when extract(hour from now() at time zone 'Africa/Douala') < 12 then '13:00' else '01:00' end as w_open,
       case when extract(hour from now() at time zone 'Africa/Douala') < 12 then '14:00' else '02:00' end as w_close \gset

update public.withdrawal_rules set allowed_weekdays = array[:douala_dow]::smallint[] where id = 1;
select tests.authenticate_as(tests.id('sch'));
select tests.withdraw('sch', 10000) as r \gset
select tests.as_owner();
update public.withdrawal_rules
   set allowed_weekdays = (select array_agg(d)::smallint[] from generate_series(1, 7) d where d <> :douala_dow)
 where id = 1;
select tests.authenticate_as(tests.id('sch'));
select tests.withdraw('sch', 10000) as r2 \gset
select tests.as_owner();
select tests.status_is(:'r', 'ok', 'schedule: open on today''s weekday in Cameroon');
select tests.error_is(:'r2', 'Withdrawals are not available today.', 'schedule: closed when today (Cameroon) is not allowed');
select tests.field_is(:'r2', 'hint', 'closed_today', 'schedule: hint closed_today');

update public.withdrawal_rules
   set allowed_weekdays = '{1,2,3,4,5,6,7}', open_time = :'w_open', close_time = :'w_close'
 where id = 1;
select tests.authenticate_as(tests.id('sch'));
select tests.withdraw('sch', 10000) as r \gset
select tests.as_owner();
select tests.error_is(:'r', format('Withdrawals are open from %s to %s (Cameroon time).', :'w_open', :'w_close'),
  'schedule: refused outside the opening hours (Cameroon time)');
select tests.field_is(:'r', 'hint', 'outside_hours', 'schedule: hint outside_hours');

update public.withdrawal_rules set open_time = '00:00', close_time = '24:00' where id = 1;
select tests.authenticate_as(tests.id('sch'));
select tests.withdraw('sch', 10000) as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'ok', 'schedule: open inside the hours');
select throws_ok($$ update public.withdrawal_rules set open_time = '08:00', close_time = null where id = 1 $$,
  '23514', null, 'schedule: an opening time needs a closing time');
select throws_ok($$ update public.withdrawal_rules set open_time = '18:00', close_time = '08:00' where id = 1 $$,
  '23514', null, 'schedule: the opening comes before the closing');
select throws_ok($$ update public.withdrawal_rules set allowed_weekdays = '{0,8}' where id = 1 $$,
  '23514', null, 'schedule: weekdays are 1 (Monday) to 7 (Sunday)');
update public.withdrawal_rules set open_time = null, close_time = null where id = 1;


-- ====== 5. confirm_payouts: no future date (Africa/Douala) ==================

insert into public.machines (id, name, category, price_cents, rate_bps, period_days, term_cycles, max_per_user)
values (tests.new_id('hm'), 'Hardening machine', 'solar', 100000, 1000, 7, 2, 1);
insert into public.user_machines (id, user_id, machine_id, price_paid_cents, rate_bps, period_days, term_cycles, next_payout_at)
values (tests.new_id('hum'), tests.id('pay'), tests.id('hm'), 100000, 1000, 7, 2, now() - interval '1 day');
select (now() at time zone 'Africa/Douala')::date as douala_today,
       (now() at time zone 'Africa/Douala')::date + 1 as douala_tomorrow \gset

select tests.authenticate_as(tests.id('admin'));
select throws_ok(format('select public.confirm_payouts(%L::date)', :'douala_tomorrow'),
  'P0001', 'Payouts cannot be confirmed for a future date.', 'payouts: tomorrow (Cameroon) is refused');
select throws_ok('select public.confirm_payouts(null)', 'P0001', 'Choose a payout date.', 'payouts: a date is required');
select lives_ok(format('select public.confirm_payouts(%L::date)', :'douala_today'), 'payouts: today (Cameroon) confirms');
select tests.as_owner();
select is((select count(*)::int from public.payout_batches where payout_date = :'douala_tomorrow'::date), 0,
  'payouts: the refused date left no batch');
select is(tests.balance(tests.id('pay')), 10000::bigint, 'payouts: today''s payout was credited (10 % of 1 000 FCFA)');


-- ====== 4. money states only move forward ==================================

-- Payouts and batches.
select throws_ok($$ update public.payouts set amount_cents = 1 where user_id = tests.id('pay') $$,
  'P0001', 'Payouts cannot be changed or deleted once paid.', 'payouts: a payout cannot be changed');
select throws_ok($$ delete from public.payouts where user_id = tests.id('pay') $$,
  'P0001', 'Payouts cannot be changed or deleted once paid.', 'payouts: nor deleted');
select throws_ok(format('delete from public.payout_batches where payout_date = %L', :'douala_today'),
  'P0001', 'Payout batches cannot be deleted.', 'batches: a confirmed batch cannot be deleted (its date could be paid again)');
select throws_ok(format('update public.payout_batches set status = %L where payout_date = %L', 'draft', :'douala_today'),
  'P0001', 'A confirmed payout batch cannot be reopened.', 'batches: confirmed -> draft is refused');
select throws_ok(format('update public.payout_batches set payout_date = payout_date - 1 where payout_date = %L', :'douala_today'),
  'P0001', 'A payout batch''s date cannot be changed.', 'batches: its date cannot move');
select throws_ok(format('update public.payout_batches set total_cents = 999 where payout_date = %L', :'douala_today'),
  'P0001', 'A payout batch''s total must equal its payouts.', 'batches: its total stays the sum of its payouts');
select tests.authenticate_as(tests.id('admin'));
select tests.try_exec(format('delete from public.payout_batches where payout_date = %L', :'douala_today')) as del \gset
select tests.try_exec(format('insert into public.payouts (batch_id, user_machine_id, user_id, payout_date, amount_cents) '
  || 'select id, %L, %L, payout_date, 500 from public.payout_batches where payout_date = %L',
  tests.id('hum'), tests.id('pay'), :'douala_today')) as ins \gset
select tests.as_owner();
select is((select count(*)::int from public.payout_batches where payout_date = :'douala_today'::date), 1,
  'batches: an admin''s direct delete changes nothing (read-only policy)');
select is(:'ins'::text, '42501'::text, 'payouts: an admin cannot insert a payout directly');

-- Deposits.
insert into public.deposits (id, user_id, amount_cents, method, reference)
values (tests.new_id('dep_a'), tests.id('pay'), 40000, 'mtn_momo', 'TEST-PAY-A'),
       (tests.new_id('dep_b'), tests.id('pay'), 40000, 'mtn_momo', 'TEST-PAY-B');
select tests.authenticate_as(tests.id('admin'));
select throws_ok($$ update public.deposits set status = 'pending' where id = tests.id('wes_dep') $$,
  'P0001', 'This deposit is already approved: it cannot become pending.', 'deposits: approved -> pending is refused');
select throws_ok($$ update public.deposits set status = 'approved' where id = tests.id('dep_a') $$,
  'P0001', 'Approve a deposit with approve_deposit(), which credits the wallet.',
  'deposits: an admin cannot approve by a direct update (no wallet credit)');
select throws_ok($$ update public.deposits set amount_cents = 4000000 where id = tests.id('dep_a') $$,
  'P0001', 'A deposit''s account, amount, method and reference cannot be changed.', 'deposits: the amount is fixed');
select lives_ok($$ update public.deposits set status = 'rejected', reviewed_at = now() where id = tests.id('dep_a') $$,
  'deposits: rejecting a pending deposit directly still works (Admin > Deposits)');
select lives_ok($$ select public.approve_deposit(tests.id('dep_b')) $$, 'deposits: approve_deposit still works');
select tests.as_owner();
select throws_ok($$ update public.deposits set status = 'pending' where id = tests.id('dep_a') $$,
  'P0001', 'This deposit is already rejected: it cannot become pending.', 'deposits: rejected -> pending is refused, even for the owner');

-- Withdrawals (kay has requested ones).
insert into tests.ids (name, id)
select 'kay_w2', id from public.withdrawals where user_id = tests.id('kay') and amount_cents = 150000;
select tests.authenticate_as(tests.id('admin'));
select throws_ok($$ update public.withdrawals set status = 'approved' where id = tests.id('kay_w2') $$,
  'P0001', 'Change a withdrawal''s status with review_withdrawal().', 'withdrawals: no direct status change by an admin');
select throws_ok($$ update public.withdrawals set payout_account = '+237677000000' where id = tests.id('kay_w2') $$,
  'P0001', 'A withdrawal''s amounts and payout details cannot be changed after it is requested.',
  'withdrawals: the payout number is fixed');
select throws_ok($$ update public.withdrawals set amount_cents = 1, net_cents = 1 where id = tests.id('kay_w2') $$,
  'P0001', 'A withdrawal''s amounts and payout details cannot be changed after it is requested.',
  'withdrawals: so are the amounts');
select lives_ok($$ select public.review_withdrawal(tests.id('kay_w2'), 'approved') $$, 'withdrawals: review_withdrawal approves');
select lives_ok($$ select public.review_withdrawal(tests.id('kay_w2'), 'paid') $$, 'withdrawals: and marks paid');
select tests.as_owner();
select throws_ok($$ update public.withdrawals set status = 'requested' where id = tests.id('kay_w2') $$,
  'P0001', 'This withdrawal is paid: it cannot become requested.', 'withdrawals: paid -> requested is refused, even for the owner');
select throws_ok($$ update public.withdrawals set status = 'requested' where id = tests.id('kay_w1') $$,
  'P0001', 'This withdrawal is rejected: it cannot become requested.', 'withdrawals: rejected -> requested is refused');


-- ====== 7. refused claims count toward the rate limit =======================

select tests.authenticate_as(tests.id('rat'));
select tests.claim('rat', 'CAPD0003') as r \gset
select tests.claim('rat', 'CAPD0002') as r2 \gset
select tests.claim('rat', 'abc') as r3 \gset
do $$
begin
  for i in 1..3 loop perform tests.claim('rat', 'CAPD0003'); end loop;
  for i in 1..4 loop perform tests.claim('rat', 'ab' || i); end loop;
end $$;
select tests.claim('rat', 'CAPD0004') as r4 \gset
select tests.as_owner();
select tests.status_is(:'r', 'error', 'claims: someone else''s credited payment is a returned refusal');
select tests.field_is(:'r', 'code', 'already_used', 'claims: code already_used');
select tests.error_is(:'r', 'This transaction has already been used.', 'claims: with the same message as before');
select tests.field_is(:'r2', 'code', 'not_owner', 'claims: a registered payer''s payment: code not_owner');
select tests.field_is(:'r3', 'code', 'bad_id', 'claims: a malformed id: code bad_id');
select is((select count(*)::int from public.sms_claim_attempts where user_id = tests.id('rat')), 10,
  'claims: all ten refused attempts were kept');
select tests.error_is(:'r4', 'Too many attempts. Please wait and try again.',
  'claims: so the eleventh is rate-limited');


-- ====== privileges ==========================================================

select ok(not has_function_privilege('anon', 'public.admin_set_sms_daily_caps(bigint, bigint)', 'execute')
          and not has_function_privilege('anon', 'public.admin_record_sms_message_as_payment(uuid, text, text, bigint, text)', 'execute')
          and not has_function_privilege('anon', 'public.admin_dismiss_sms_message(uuid, text)', 'execute'),
  'privileges: visitors cannot call the new admin functions');
select ok(not has_function_privilege('authenticated',
            'public.sms_record_payment(text, text, bigint, text, text, text, timestamptz, text, text, bigint, bigint, bigint, text)', 'execute')
          and not has_function_privilege('authenticated',
            'public.sms_record_message(text, text, text, text, text, text, bigint, bigint, bigint, text, timestamptz, text)', 'execute'),
  'privileges: users cannot record payments or messages');
select ok(not has_function_privilege('authenticated', 'public.sms_auto_credit_hold(uuid, bigint)', 'execute')
          and not has_function_privilege('authenticated', 'public.sms_hold_for_admin(uuid, text, text, uuid)', 'execute')
          and not has_function_privilege('authenticated', 'public.sms_balance_chain_check(text, timestamptz, bigint, bigint[], uuid, uuid)', 'execute')
          and not has_function_privilege('anon', 'public.sms_claim_refusal(text)', 'execute'),
  'privileges: the internal helpers are not callable from the API');
select is((select pronargs::int from pg_proc where oid = 'public.sms_claim_payment(uuid, text)'::regprocedure), 2,
  'claim: still a user and a transaction id only');


-- ====== the books ===========================================================

select is_empty(
  $$ select p.transaction_id from public.sms_payments p join public.deposits d on d.id = p.deposit_id
      where d.amount_cents <> p.amount_cents or d.user_id <> p.matched_user_id or d.status <> 'approved' $$,
  'books: every credited payment has an approved deposit of exactly its amount, for its owner');
select is_empty(
  $$ select * from tests.ledger_mismatches() $$,
  'reconciliation: every wallet equals its latest ledger balance and its ledger sum');

select * from finish();
rollback;
