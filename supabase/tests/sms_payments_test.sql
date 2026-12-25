-- Mobile Money SMS deposits (0004), as pgTAP.
--
-- Rules under test:
--   * one transaction id is credited exactly once; the amount always comes from the SMS;
--   * auto-credit only when the payer number is the account's registered phone AND the
--     user has an open deposit request (sms_open_deposit_request) for that operator, or
--     the payer number is one the user named on the request and the amount matches;
--   * otherwise the payment waits ('unmatched') for a claim by transaction id;
--   * claim-first and SMS-first both end credited to the claimer.
-- The real two-session race on one id is in ci/race_test.sh.
begin;
\ir _helpers.psql
select no_plan();

do $$
begin
  perform tests.create_user('ann', '+237690005001');
  perform tests.create_user('ben', '+237690005002');
  perform tests.create_user('cat', '+237690005003');
  perform tests.create_user('dan', '+237690005004');
  perform tests.create_user('eve', '+237690005005');
  perform tests.create_user('fay', '+237690005006');
  perform tests.create_user('gus', '+237690005007');
  perform tests.create_user('hal', '+237690005008');
  perform tests.create_user('ivy', '+237690005009');
  perform tests.create_user('jon', '+237690005010');
  perform tests.create_user('kim', '+237690005011');
  perform tests.create_user('lea', '+237690005012');
  perform tests.create_user('max', '+237690005013');
  perform tests.create_user('oli', '+237690005014');
  perform tests.create_user('pam', null);
  perform tests.create_user('rex', '+237690005016');
  perform tests.create_user('sue', '+237690005017');
  perform tests.create_user('tom', '+237690005018');
  perform tests.create_user('uma', '+237690005020');
  perform tests.create_user('vic', '+237690005020');   -- same number as uma
end $$;

-- The forwarder posting an SMS (call as the service role).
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

-- The deposit page (call as that user).
create function tests.claim(p_user text, p_txn text)
returns jsonb
language sql
as $$
  select tests.try_jsonb(format('select public.sms_claim_payment(%L, %L)', tests.id(p_user), p_txn));
$$;

create function tests.open_request(p_user text, p_provider text, p_amount bigint, p_payer text default null)
returns jsonb
language sql
as $$
  select tests.try_jsonb(format('select public.sms_open_deposit_request(%L, %L, %s, %L)',
                                tests.id(p_user), p_provider, p_amount, p_payer));
$$;

grant execute on all functions in schema tests to anon, authenticated, service_role;


-- ====== 1. registered number + open request = automatic credit =============

select tests.authenticate_as(tests.id('ann'));
select tests.open_request('ann', 'mtn_momo', 100000) as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'open', 'request: ann opens a 1 000 FCFA MTN deposit request');
select is((:'r'::jsonb ->> 'expires_at')::timestamptz, now() + interval '24 hours',
  'request: it stays open for 24 hours');

select tests.as_service_role();
select tests.record_sms('mtn_momo', 'MTN0000001', 50000, '+237690005001') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'credited',
  'auto: an SMS from ann''s registered number while her MTN request is open is credited');
select tests.field_is(:'r', 'user_id', tests.id('ann')::text, 'auto: credited to ann');
select tests.field_is(:'r', 'amount_cents', '50000',
  'auto: the amount is the SMS amount (500 FCFA), not the 1 000 FCFA ann typed');
select is(tests.balance(tests.id('ann')), 50000::bigint, 'auto: ann''s wallet holds 500 FCFA');
select results_eq(
  $$ select status, matched_user_id, deposit_id is not null, credited_at is not null
       from public.sms_payments where transaction_id = 'MTN0000001' $$,
  $$ values ('credited'::text, tests.id('ann'), true, true) $$,
  'auto: the payment is marked credited, matched to ann and linked to a deposit');
select results_eq(
  $$ select d.amount_cents, d.method, d.status, d.user_id
       from public.deposits d join public.sms_payments p on p.deposit_id = d.id
      where p.transaction_id = 'MTN0000001' $$,
  $$ values (50000::bigint, 'mtn_momo'::text, 'approved'::text, tests.id('ann')) $$,
  'auto: one approved 500 FCFA deposit appears in ann''s history');
select results_eq(
  $$ select amount_cents, balance_after_cents, entry_type from public.ledger_entries
      where user_id = tests.id('ann') $$,
  $$ values (50000::bigint, 50000::bigint, 'deposit'::text) $$,
  'auto: one deposit ledger entry');
select results_eq(
  $$ select r.status, r.credited_amount_cents, r.fulfilled_payment_id = p.id
       from public.sms_deposit_requests r, public.sms_payments p
      where r.user_id = tests.id('ann') and r.amount_cents = 100000
        and p.transaction_id = 'MTN0000001' $$,
  $$ values ('fulfilled'::text, 50000::bigint, true) $$,
  'auto: the request becomes fulfilled, credited_amount_cents = the SMS amount');
select is(
  (select count(*)::int from public.audit_logs
    where action = 'sms_deposit_credited'
      and target_id = (select id::text from public.sms_payments where transaction_id = 'MTN0000001')),
  1, 'auto: the credit is written to audit_logs');


-- ====== 2. the phone retries the same SMS ==================================

select tests.as_service_role();
select tests.record_sms('mtn_momo', 'MTN0000001', 50000, '+237690005001') as r \gset
select tests.record_sms('mtn_momo', ' mtn 0000001 ', 50000, '+237690005001') as r2 \gset
select tests.record_sms('mtn_momo', 'MTN0000001', 9999900, '+237690005001') as r3 \gset
select tests.as_owner();
select tests.status_is(:'r', 'duplicate', 'duplicate: the same SMS recorded twice is reported as a duplicate');
select tests.status_is(:'r2', 'duplicate', 'duplicate: other spacing or case is the same transaction id');
select tests.status_is(:'r3', 'duplicate', 'duplicate: a replay carrying a bigger amount changes nothing');
select is((select count(*)::int from public.sms_payments where transaction_id = 'MTN0000001'), 1,
  'duplicate: still one payment row');
select is(tests.balance(tests.id('ann')), 50000::bigint, 'duplicate: ann was credited once');
select is((select count(*)::int from public.deposits where user_id = tests.id('ann')), 1,
  'duplicate: still one deposit');
select is((select count(*)::int from public.ledger_entries where user_id = tests.id('ann')), 1,
  'duplicate: still one ledger entry');


-- ====== 3. registered number, no open request: waits for a claim ===========

select tests.as_service_role();
select tests.record_sms('mtn_momo', 'MTN0000002', 30000, '+237690005002') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'unmatched',
  'no request: a payment from ben''s registered number with no open request is NOT auto-credited');
select is(tests.balance(tests.id('ben')), 0::bigint, 'no request: ben''s wallet is unchanged');
select is((select matched_user_id from public.sms_payments where transaction_id = 'MTN0000002'), null::uuid,
  'no request: the payment has no owner yet');

select tests.authenticate_as(tests.id('ben'));
select tests.claim('ben', 'MTN0000002') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'credited', 'no request: ben claims it by transaction id and is credited');
select tests.field_is(:'r', 'amount_cents', '30000', 'no request: with the SMS amount');
select is(tests.balance(tests.id('ben')), 30000::bigint, 'no request: ben''s wallet holds 300 FCFA');


-- ====== 4. claim first, SMS afterwards =====================================

select tests.authenticate_as(tests.id('cat'));
select tests.claim('cat', 'MTN0000003') as r \gset
select tests.authenticate_as(tests.id('dan'));
select tests.claim('dan', 'MTN0000003') as r2 \gset
select tests.as_owner();
select tests.status_is(:'r', 'pending', 'claim first: cat''s claim waits for the SMS');
select is((select status from public.sms_claims where user_id = tests.id('cat') and transaction_id = 'MTN0000003'),
  'pending', 'claim first: a pending claim is stored');
select tests.error_is(:'r2', 'This transaction has already been used.',
  'claim first: a second account cannot squat on an id somebody is waiting for');

select tests.as_service_role();
select tests.record_sms('mtn_momo', 'MTN0000003', 120000, '+237655005099') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'credited', 'claim first: when the SMS arrives (from an unknown number) it is credited');
select tests.field_is(:'r', 'user_id', tests.id('cat')::text, 'claim first: to the user who claimed it');
select is(tests.balance(tests.id('cat')), 120000::bigint, 'claim first: cat''s wallet holds 1 200 FCFA');
select is((select status from public.sms_claims where user_id = tests.id('cat') and transaction_id = 'MTN0000003'),
  'matched', 'claim first: the claim is marked matched');
select is(tests.balance(tests.id('dan')), 0::bigint, 'claim first: the squatter got nothing');


-- ====== 5. SMS first, claim afterwards; a second claimant is refused =======

select tests.as_service_role();
select tests.record_sms('orange_money', 'PP261225.1200.T00004', 75000, '+237655005098') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'unmatched', 'SMS first: an Orange payment from an unknown number waits');

select tests.authenticate_as(tests.id('eve'));
select tests.claim('eve', '  pp261225.1200.t00004 ') as r \gset
select tests.authenticate_as(tests.id('dan'));
select tests.claim('dan', 'PP261225.1200.T00004') as r2 \gset
select tests.authenticate_as(tests.id('eve'));
select tests.claim('eve', 'PP261225.1200.T00004') as r3 \gset
select tests.as_owner();
select tests.status_is(:'r', 'credited', 'SMS first: eve claims it, typed in lower case with spaces, and is credited');
select tests.field_is(:'r', 'amount_cents', '75000', 'SMS first: the amount comes from the SMS');
select tests.error_is(:'r2', 'This transaction has already been used.',
  'claim once: a second user claiming the same id is refused');
select tests.status_is(:'r3', 'already_credited', 'claim once: eve claiming again is told it is already credited');
select is(tests.balance(tests.id('eve')), 75000::bigint, 'claim once: eve was credited exactly once');
select is(tests.balance(tests.id('dan')), 0::bigint, 'claim once: the refused claimant''s wallet is untouched');
select is((select count(*)::int from public.deposits where user_id = tests.id('dan')), 0,
  'claim once: the refused claimant has no deposit');
select is((select count(*)::int from public.ledger_entries where user_id = tests.id('dan')), 0,
  'claim once: the refused claimant has no ledger entry');


-- ====== 6. paid first, then opened the request (within 30 minutes) =========

select tests.as_service_role();
select tests.record_sms('mtn_momo', 'MTN0000005', 40000, '+237690005006') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'unmatched', 'pay first: fay pays before opening a request; the payment waits');

select tests.authenticate_as(tests.id('fay'));
select tests.open_request('fay', 'mtn_momo', 60000) as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'fulfilled',
  'pay first: opening the request picks up her payment from the last 30 minutes');
select tests.field_is(:'r', 'credited_amount_cents', '40000',
  'pay first: credited with the SMS amount (400 FCFA), not the 600 FCFA typed');
select is(tests.balance(tests.id('fay')), 40000::bigint, 'pay first: fay''s wallet holds 400 FCFA');
select results_eq(
  $$ select r.status, r.credited_amount_cents, p.status, p.matched_user_id
       from public.sms_deposit_requests r join public.sms_payments p on p.id = r.fulfilled_payment_id
      where r.user_id = tests.id('fay') $$,
  $$ values ('fulfilled'::text, 40000::bigint, 'credited'::text, tests.id('fay')) $$,
  'pay first: the request is fulfilled and the payment credited to fay');


-- ====== 7. pay first: wrong operator, too old ==============================

select tests.as_service_role();
select tests.record_sms('orange_money', 'PP261225.1200.T00006', 20000, '+237690005007') as r \gset
select tests.authenticate_as(tests.id('gus'));
select tests.open_request('gus', 'mtn_momo', 50000) as r2 \gset
select tests.as_owner();
select tests.status_is(:'r', 'unmatched', 'pay first: gus pays on Orange with no request open');
select tests.status_is(:'r2', 'open', 'pay first: an MTN request does not pick up an Orange payment');
select is(tests.balance(tests.id('gus')), 0::bigint, 'pay first: nothing credited across operators');

update public.sms_payments set received_at = now() - interval '31 minutes'
 where transaction_id = 'PP261225.1200.T00006';
select tests.authenticate_as(tests.id('gus'));
select tests.open_request('gus', 'orange_money', 50000) as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'open', 'pay first: a payment received more than 30 minutes ago is not picked up');
select is(tests.balance(tests.id('gus')), 0::bigint, 'pay first: still nothing credited');
select is((select status from public.sms_deposit_requests where user_id = tests.id('gus') and provider = 'mtn_momo'),
  'expired', 'one open request: opening a new request expires the previous one');

select tests.as_service_role();
select tests.record_sms('orange_money', 'PP261225.1200.T00007', 25000, '+237690005007') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'credited', 'auto: with the Orange request open, gus''s next Orange SMS is credited');
select is(tests.balance(tests.id('gus')), 25000::bigint, 'auto: gus''s wallet holds 250 FCFA');
select results_eq(
  $$ select status, credited_amount_cents from public.sms_deposit_requests
      where user_id = tests.id('gus') and provider = 'orange_money' $$,
  $$ values ('fulfilled'::text, 25000::bigint) $$,
  'auto: the Orange request is fulfilled with the SMS amount');
select is((select status from public.sms_payments where transaction_id = 'PP261225.1200.T00006'), 'unmatched',
  'pay first: the old payment still waits for a claim');


-- ====== 8. a claim by transaction id also fulfils the open request =========

select tests.authenticate_as(tests.id('hal'));
select tests.open_request('hal', 'orange_money', 90000) as r \gset
select tests.as_service_role();
select tests.record_sms('orange_money', 'PP261225.1200.T00008', 90000, '+237655005097') as r2 \gset
select tests.authenticate_as(tests.id('hal'));
select tests.claim('hal', 'PP261225.1200.T00008') as r3 \gset
select tests.as_owner();
select tests.status_is(:'r', 'open', 'claim + request: hal opens an Orange request');
select tests.status_is(:'r2', 'unmatched',
  'claim + request: a payment from a number nobody registered or named waits, even with a matching amount');
select tests.status_is(:'r3', 'credited', 'claim + request: hal claims it by transaction id');
select results_eq(
  $$ select r.status, r.credited_amount_cents, r.fulfilled_payment_id = p.id
       from public.sms_deposit_requests r, public.sms_payments p
      where r.user_id = tests.id('hal') and p.transaction_id = 'PP261225.1200.T00008' $$,
  $$ values ('fulfilled'::text, 90000::bigint, true) $$,
  'claim + request: the claim marks hal''s open request fulfilled');
select is(tests.balance(tests.id('hal')), 90000::bigint, 'claim + request: hal is credited once');


-- ====== 9. paying from another (unregistered) number =======================

select tests.authenticate_as(tests.id('ivy'));
select tests.open_request('ivy', 'mtn_momo', 200000, '0655005009') as bad \gset
select tests.open_request('ivy', 'mtn_momo', 200000, '+237655005009') as r \gset
select tests.as_service_role();
select tests.record_sms('mtn_momo', 'MTN0000009', 150000, '+237655005009') as r2 \gset
select tests.as_owner();
select tests.error_is(:'bad', 'Invalid payer number.', 'other payer: a number that is not E.164 is refused');
select tests.status_is(:'r', 'open', 'other payer: ivy names the unregistered number she will pay from');
select is((select payer_msisdn from public.sms_deposit_requests where user_id = tests.id('ivy') and status = 'open'),
  '+237655005009', 'other payer: the named number is stored on the request');
select tests.status_is(:'r2', 'unmatched',
  'other payer: an SMS from that number for a different amount is NOT credited');
select is(tests.balance(tests.id('ivy')), 0::bigint, 'other payer: ivy''s wallet is unchanged');

select tests.as_service_role();
select tests.record_sms('mtn_momo', 'MTN0000010', 200000, '+237655005009') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'credited',
  'other payer: an SMS from that number for exactly the requested amount is credited');
select tests.field_is(:'r', 'user_id', tests.id('ivy')::text, 'other payer: to ivy');
select is(tests.balance(tests.id('ivy')), 200000::bigint, 'other payer: ivy''s wallet holds 2 000 FCFA');
select results_eq(
  $$ select status, credited_amount_cents from public.sms_deposit_requests
      where user_id = tests.id('ivy') and payer_msisdn = '+237655005009' $$,
  $$ values ('fulfilled'::text, 200000::bigint) $$,
  'other payer: the request is fulfilled');


-- ====== 10. two requests name the same number and amount ===================

select tests.authenticate_as(tests.id('jon'));
select tests.open_request('jon', 'orange_money', 300000, '+237655005010') as r \gset
select tests.authenticate_as(tests.id('kim'));
select tests.open_request('kim', 'orange_money', 300000, '+237655005010') as r2 \gset
select tests.as_service_role();
select tests.record_sms('orange_money', 'PP261225.1200.T00011', 300000, '+237655005010') as r3 \gset
select tests.as_owner();
select tests.status_is(:'r', 'open', 'ambiguous: jon names +237655005010 for 3 000 FCFA');
select tests.status_is(:'r2', 'open', 'ambiguous: kim names the same number and amount');
select tests.status_is(:'r3', 'review', 'ambiguous: the SMS goes to review instead of guessing');
select is(tests.balance(tests.id('jon')) + tests.balance(tests.id('kim')), 0::bigint,
  'ambiguous: neither wallet is credited');

select tests.authenticate_as(tests.id('jon'));
select tests.claim('jon', 'PP261225.1200.T00011') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'credited', 'ambiguous: the payer settles it by claiming the transaction id');
select is(tests.balance(tests.id('jon')), 300000::bigint, 'ambiguous: jon is credited');
select is(tests.balance(tests.id('kim')), 0::bigint, 'ambiguous: kim is not');
select is((select status from public.sms_deposit_requests where user_id = tests.id('jon')), 'fulfilled',
  'ambiguous: jon''s request is fulfilled');
select is((select status from public.sms_deposit_requests where user_id = tests.id('kim')), 'open',
  'ambiguous: kim''s request stays open');


-- ====== 11. a number registered to someone else ============================

select tests.authenticate_as(tests.id('lea'));
select tests.open_request('lea', 'mtn_momo', 50000, '+237690005001') as r \gset
select tests.as_owner();
select tests.error_is(:'r', 'Payments from this number need the transaction ID.',
  'other payer: naming a number registered to another account is refused');
select is((select count(*)::int from public.sms_deposit_requests where user_id = tests.id('lea')), 0,
  'other payer: no request was stored for lea');

-- Named while unregistered, registered by someone else later: still never credits max.
select tests.authenticate_as(tests.id('max'));
select tests.open_request('max', 'mtn_momo', 70000, '+237655005013') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'open', 'other payer: max names +237655005013');
do $$ begin perform tests.create_user('ned', '+237655005013'); end $$;
select tests.as_service_role();
select tests.record_sms('mtn_momo', 'MTN0000013', 70000, '+237655005013') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'unmatched',
  'registered number: once ned registers that number, its SMS never credits max');
select is(tests.balance(tests.id('max')) + tests.balance(tests.id('ned')), 0::bigint,
  'registered number: neither max nor ned (no open request) is credited');
select is((select status from public.sms_deposit_requests where user_id = tests.id('max')), 'open',
  'registered number: max''s request stays open');


-- ====== 12. typing your own registered number counts as "my number" ========

select tests.authenticate_as(tests.id('oli'));
select tests.open_request('oli', 'orange_money', 100000, '+237690005014') as r \gset
select tests.as_service_role();
select tests.record_sms('orange_money', 'PP261225.1200.T00014', 65000, '+237690005014') as r2 \gset
select tests.as_owner();
select tests.status_is(:'r', 'open', 'own number: oli types her own registered number');
select is((select payer_msisdn from public.sms_deposit_requests where user_id = tests.id('oli')), null::text,
  'own number: it is stored as null (= the registered number)');
select tests.status_is(:'r2', 'credited', 'own number: a payment of any amount from it is credited');
select is(tests.balance(tests.id('oli')), 65000::bigint, 'own number: with the SMS amount');


-- ====== 13. request validation =============================================

select tests.authenticate_as(tests.id('pam'));
select tests.open_request('pam', 'mtn_momo', 50000) as r \gset
select tests.authenticate_as(tests.id('ann'));
select tests.open_request('ann', 'mtn_momo', 49999) as r1 \gset
select tests.open_request('ann', 'mtn_momo', 1000000001) as r2 \gset
select tests.open_request('ann', 'bank_transfer', 50000) as r3 \gset
select tests.try_jsonb(format('select public.sms_open_deposit_request(%L, %L, %s)',
                              tests.id('ben'), 'mtn_momo', 50000)) as r4 \gset
select tests.open_request('ann', 'mtn_momo', 50000) as r5 \gset
select tests.open_request('ann', 'orange_money', 1000000000) as r6 \gset
select tests.as_owner();
select tests.error_is(:'r', 'Add your phone number to your profile first.',
  'request: an account without a phone number cannot open one');
select tests.error_is(:'r1', 'Invalid amount.', 'request: below 500 FCFA is refused');
select tests.error_is(:'r2', 'Invalid amount.', 'request: above 10 000 000 FCFA is refused');
select tests.error_is(:'r3', 'Unknown provider.',
  'request: only mobile-money methods (a bank transfer has no SMS to match)');
select tests.error_is(:'r4', 'Not authorized.', 'request: nobody can open a request for another user');
select tests.status_is(:'r5', 'open', 'request: 500 FCFA is accepted');
select tests.status_is(:'r6', 'open', 'request: 10 000 000 FCFA is accepted');
select is((select count(*)::int from public.sms_deposit_requests where user_id = tests.id('ann') and status = 'open'),
  1, 'one open request: a user never has two open requests');

-- Expiry.
select tests.authenticate_as(tests.id('rex'));
select tests.open_request('rex', 'mtn_momo', 50000) as r \gset
select tests.as_owner();
update public.sms_deposit_requests set expires_at = now() - interval '1 second' where user_id = tests.id('rex');
select tests.as_service_role();
select tests.record_sms('mtn_momo', 'MTN0000016', 50000, '+237690005016') as r2 \gset
select tests.as_owner();
select tests.status_is(:'r', 'open', 'expiry: rex opens a request');
select tests.status_is(:'r2', 'unmatched', 'expiry: after 24 hours the request no longer auto-credits');
select is(tests.balance(tests.id('rex')), 0::bigint, 'expiry: rex''s wallet is unchanged');


-- ====== 14. frozen account, shared number ==================================

select tests.authenticate_as(tests.id('tom'));
select tests.open_request('tom', 'mtn_momo', 50000) as r \gset
select tests.as_owner();
update public.profiles set frozen = true where id = tests.id('tom');
select tests.as_service_role();
select tests.record_sms('mtn_momo', 'MTN0000018', 50000, '+237690005018') as r2 \gset
select tests.authenticate_as(tests.id('tom'));
select tests.claim('tom', 'MTN0000018') as r3 \gset
select tests.open_request('tom', 'mtn_momo', 50000) as r4 \gset
select tests.as_owner();
select tests.status_is(:'r', 'open', 'frozen: tom opened a request before being frozen');
select tests.status_is(:'r2', 'review', 'frozen: his payment goes to review, not to the wallet');
select tests.error_is(:'r3', 'Your account is frozen.', 'frozen: he cannot claim it either');
select tests.error_is(:'r4', 'Your account is frozen.', 'frozen: nor open a new request');
select is(tests.balance(tests.id('tom')), 0::bigint, 'frozen: tom''s wallet is unchanged');

select tests.as_service_role();
select tests.record_sms('mtn_momo', 'MTN0000020', 50000, '+237690005020') as r \gset
select tests.as_owner();
select tests.status_is(:'r', 'review', 'shared number: a number on two accounts goes to review');
select is(tests.balance(tests.id('uma')) + tests.balance(tests.id('vic')), 0::bigint,
  'shared number: neither account is credited');


-- ====== 15. rate limit on guessing ids =====================================

select tests.authenticate_as(tests.id('sue'));
do $$
begin
  for i in 1..10 loop
    perform tests.claim('sue', 'GUESS' || lpad(i::text, 5, '0'));
  end loop;
end $$;
select tests.claim('sue', 'GUESS00011') as r \gset
select tests.as_owner();
select is((select count(*)::int from public.sms_claims where user_id = tests.id('sue') and status = 'pending'), 10,
  'rate limit: ten claims within an hour are accepted (as pending)');
select tests.error_is(:'r', 'Too many attempts. Please wait and try again.',
  'rate limit: the eleventh is refused');
select is((select count(*)::int from public.sms_claims where transaction_id = 'GUESS00011'), 0,
  'rate limit: the refused claim was not stored');


-- ====== 16. who may call what ==============================================

select tests.authenticate_as(tests.id('ben'));
select tests.try_jsonb(format('select public.sms_claim_payment(%L, %L)', tests.id('ann'), 'MTN0000099')) as r1 \gset
select tests.claim('ben', '12345') as r2 \gset
select tests.try_jsonb($$ select public.sms_record_payment('mtn_momo', 'MTNFAKE001', 100000000, '+237690005002',
                          'ME', null, now(), 'forged', 'MobileMoney') $$) as r3 \gset
select tests.as_anon();
select tests.claim('ben', 'MTN0000099') as r4 \gset
select tests.as_service_role();
select tests.record_sms('wave', 'MTN0000098', 1000, null) as r5 \gset
select tests.record_sms('mtn_momo', 'ab', 1000, null) as r6 \gset
select tests.record_sms('mtn_momo', 'MTN0000097', 0, null) as r7 \gset
select tests.as_owner();
select tests.error_is(:'r1', 'Not authorized.', 'claim: nobody can claim in another user''s name');
select tests.error_is(:'r2', 'Enter the transaction ID exactly as it appears in your payment SMS.',
  'claim: a too-short id is refused');
select tests.field_is(:'r3', 'sqlstate', '42501',
  'record: a signed-in user cannot record a payment SMS (service role only)');
select is((select count(*)::int from public.sms_payments where transaction_id = 'MTNFAKE001'), 0,
  'record: the forged SMS left no row');
select tests.field_is(:'r4', 'sqlstate', '42501', 'claim: anonymous visitors may not claim');
select tests.error_is(:'r5', 'Unknown provider.', 'record: a code that is not in payment_methods is refused');
select tests.error_is(:'r6', 'Missing transaction id.', 'record: an id shorter than 4 characters is refused');
select tests.error_is(:'r7', 'Invalid amount.', 'record: a zero amount is refused');
select is((select pronargs::int from pg_proc where oid = 'public.sms_claim_payment(uuid, text)'::regprocedure), 2,
  'amount: sms_claim_payment takes a user and a transaction id only, never an amount');


-- ====== 17. the books =====================================================

select is_empty(
  $$ select p.transaction_id from public.sms_payments p join public.deposits d on d.id = p.deposit_id
      where d.amount_cents <> p.amount_cents or d.user_id <> p.matched_user_id or d.status <> 'approved' $$,
  'books: every credited payment has an approved deposit of exactly its amount, for its owner');
select is_empty(
  $$ select transaction_id from public.sms_payments
      where status = 'credited' and (deposit_id is null or matched_user_id is null or credited_at is null) $$,
  'books: every credited payment is fully linked');
select is(
  (select count(*)::int from public.deposits where reference like 'SMS-%'),
  (select count(*)::int from public.sms_payments where status = 'credited'),
  'books: exactly one deposit per credited payment');
select is((select count(*)::int from public.sms_payments where status = 'credited'), 10,
  'books: the ten payments that should be credited are, and no others');
select is_empty(
  $$ select r.id from public.sms_deposit_requests r join public.sms_payments p on p.id = r.fulfilled_payment_id
      where r.credited_amount_cents is distinct from p.amount_cents or p.matched_user_id <> r.user_id $$,
  'books: every fulfilled request records exactly its payment''s amount, for its owner');
select is_empty(
  $$ select id from public.sms_deposit_requests
      where status = 'fulfilled' and (fulfilled_payment_id is null or credited_amount_cents is null) $$,
  'books: every fulfilled request points at its payment');
select is_empty(
  $$ select * from tests.ledger_mismatches() $$,
  'reconciliation: every wallet equals its latest ledger balance and its ledger sum');

select * from finish();
rollback;
