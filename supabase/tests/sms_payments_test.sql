-- ============================================================================
-- Tests for 0004_sms_payments.sql — the Mobile Money SMS deposit pipeline.
--
-- HOW TO RUN
--   Paste the whole file into the Supabase SQL Editor (or psql) on a database
--   that already has 0001 + 0002 + 0004 applied, and read the NOTICE output.
--   The last line is either "ALL TESTS PASSED" or a list of failures.
--
--   It is self-contained: it creates its own users (emails ending in
--   @smstest.invalid, transaction ids starting with TEST) and deletes
--   everything it made at the end, pass or fail.
--
-- WHAT IS PROVEN
--   1  an SMS credits exactly once, with matching deposit + ledger rows
--   2  a replayed (provider, transaction_id) does not double-credit
--   3  claim-then-SMS ends credited
--   4  SMS-then-claim ends credited (and ids are matched case/space-insensitively)
--   5  two users racing for one transaction id: exactly one credit, one deposit,
--      one ledger entry, and the loser's wallet is untouched
--   6  every test wallet equals the sum of its ledger entries
--   7  the 11th claim attempt within an hour is refused
--
-- A NOTE ON TEST 5 AND REAL CONCURRENCY
--   A single SQL script cannot run two sessions at once, so test 5 asserts the
--   post-condition that the locking produces: once the id is credited, the
--   second claimant is refused and nothing of theirs changed. The ordering
--   itself is enforced by `select ... for update` on the sms_payments row taken
--   BEFORE its status is read, plus `unique (provider, transaction_id)`.
--   To watch the lock do its job for real, open two psql sessions and in each:
--       begin;
--       select set_config('request.jwt.claims','{"sub":"<user>","role":"authenticated"}',true);
--       select public.sms_claim_payment('<user>','<same id>');
--   The second session blocks on the first's row lock until it commits, then
--   raises "This transaction has already been used."
-- ============================================================================


-- ---------------------------------------------------------------- helpers --

create or replace function public.sms_test_make_user(p_label text, p_phone text default null)
returns uuid
language plpgsql
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  -- The on_auth_user_created trigger creates the profiles + wallets rows.
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
    p_label || '@smstest.invalid', '', now(), now(), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', 'SMS test ' || p_label, 'phone', p_phone)
  );
  return v_id;
end;
$$;

-- Impersonate a signed-in user (null = the service role, which has no auth.uid()).
create or replace function public.sms_test_act_as(p_user_id uuid)
returns void
language plpgsql
as $$
begin
  if p_user_id is null then
    perform set_config('request.jwt.claims', '', true);
  else
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', p_user_id, 'role', 'authenticated')::text,
      true
    );
  end if;
end;
$$;

create or replace function public.sms_test_check(p_label text, p_ok boolean, p_detail text default null)
returns void
language plpgsql
as $$
begin
  if p_ok is not true then
    raise exception '% %', p_label, coalesce('(' || p_detail || ')', '');
  end if;
end;
$$;


-- ------------------------------------------------------------------ tests --

do $outer$
declare
  v_started timestamptz := now();
  v_users uuid[] := '{}';
  v_failures text[] := '{}';
  v_passes int := 0;

  v_a uuid; v_b uuid; v_c uuid; v_d uuid; v_f uuid; v_g uuid; v_e uuid;
  v_res jsonb;
  v_n bigint;
  v_balance bigint;
  v_payment record;
  v_i int;
  v_err text;
begin

  -- ======================================================================
  -- Setup
  -- ======================================================================
  begin
    v_a := public.sms_test_make_user('a', '+237690000771');  -- number on file
    v_b := public.sms_test_make_user('b', '+237690000772');
    v_c := public.sms_test_make_user('c', '+237690000773');
    v_d := public.sms_test_make_user('d', '+237690000774');
    v_e := public.sms_test_make_user('e', '+237690000775');
    v_f := public.sms_test_make_user('f', '+237690000776');
    v_g := public.sms_test_make_user('g', '+237690000777');
    v_users := array[v_a, v_b, v_c, v_d, v_e, v_f, v_g];
  exception when others then
    raise exception
      'Could not create the test users (%). auth.users differs between Supabase versions — adjust the column list in sms_test_make_user() and re-run.',
      sqlerrm;
  end;


  -- ======================================================================
  -- 1. An SMS credits exactly once, and the paper trail agrees
  -- ======================================================================
  begin
    perform public.sms_test_act_as(null);

    v_res := public.sms_record_payment(
      'mtn_momo', 'TESTMTN0001', 50000, '+237690000771', 'PAYER A',
      null, now(), 'Vous avez recu 500 XAF ... Transaction ID: TESTMTN0001', 'MobileMoney'
    );

    perform public.sms_test_check('1a credited', v_res->>'status' = 'credited', v_res::text);
    perform public.sms_test_check('1b amount echoed', (v_res->>'amount_cents')::bigint = 50000);

    select balance_cents into v_balance from wallets where user_id = v_a;
    perform public.sms_test_check('1c wallet is 500 FCFA', v_balance = 50000, v_balance::text);

    select count(*) into v_n from deposits
     where user_id = v_a and status = 'approved' and amount_cents = 50000 and method = 'mtn_momo';
    perform public.sms_test_check('1d exactly one approved deposit', v_n = 1, v_n::text);

    select count(*) into v_n from ledger_entries
     where user_id = v_a and entry_type = 'deposit' and amount_cents = 50000 and balance_after_cents = 50000;
    perform public.sms_test_check('1e exactly one deposit ledger entry', v_n = 1, v_n::text);

    select * into v_payment from sms_payments where provider = 'mtn_momo' and transaction_id = 'TESTMTN0001';
    perform public.sms_test_check('1f payment marked credited', v_payment.status = 'credited', v_payment.status);
    perform public.sms_test_check('1g matched to user a', v_payment.matched_user_id = v_a);
    perform public.sms_test_check('1h deposit linked', v_payment.deposit_id is not null);
    perform public.sms_test_check('1i credited_at set', v_payment.credited_at is not null);

    select count(*) into v_n from audit_logs
     where action = 'sms_deposit_credited' and target_id = v_payment.id::text and admin_id is null;
    perform public.sms_test_check('1j audit row written', v_n = 1, v_n::text);

    v_passes := v_passes + 1;
  exception when others then
    v_failures := v_failures || ('TEST 1 (credit once): ' || sqlerrm);
  end;


  -- ======================================================================
  -- 2. The phone retries the same SMS — no second credit
  -- ======================================================================
  begin
    perform public.sms_test_act_as(null);

    v_res := public.sms_record_payment(
      'mtn_momo', 'TESTMTN0001', 50000, '+237690000771', 'PAYER A',
      null, now(), 'retry of the same message', 'MobileMoney'
    );
    perform public.sms_test_check('2a reported as duplicate', v_res->>'status' = 'duplicate', v_res::text);

    -- Different casing / stray spaces must collapse onto the same row too.
    v_res := public.sms_record_payment(
      'mtn_momo', ' testmtn0001 ', 50000, '+237690000771', 'PAYER A',
      null, now(), 'retry, sloppily typed', 'MobileMoney'
    );
    perform public.sms_test_check('2b normalised retry is a duplicate', v_res->>'status' = 'duplicate', v_res::text);

    select count(*) into v_n from sms_payments where transaction_id = 'TESTMTN0001';
    perform public.sms_test_check('2c still one payment row', v_n = 1, v_n::text);

    select balance_cents into v_balance from wallets where user_id = v_a;
    perform public.sms_test_check('2d wallet unchanged', v_balance = 50000, v_balance::text);

    select count(*) into v_n from deposits where user_id = v_a;
    perform public.sms_test_check('2e still one deposit', v_n = 1, v_n::text);

    select count(*) into v_n from ledger_entries where user_id = v_a;
    perform public.sms_test_check('2f still one ledger entry', v_n = 1, v_n::text);

    v_passes := v_passes + 1;
  exception when others then
    v_failures := v_failures || ('TEST 2 (duplicate SMS): ' || sqlerrm);
  end;


  -- ======================================================================
  -- 3. Claim first, SMS afterwards
  -- ======================================================================
  begin
    perform public.sms_test_act_as(v_b);
    v_res := public.sms_claim_payment(v_b, 'TESTMTN0002');
    perform public.sms_test_check('3a claim is pending', v_res->>'status' = 'pending', v_res::text);

    select count(*) into v_n from sms_claims
     where user_id = v_b and transaction_id = 'TESTMTN0002' and status = 'pending';
    perform public.sms_test_check('3b pending claim stored', v_n = 1, v_n::text);

    select balance_cents into v_balance from wallets where user_id = v_b;
    perform public.sms_test_check('3c nothing credited yet', v_balance = 0, v_balance::text);

    -- Nobody else may squat on an id somebody is already waiting on.
    perform public.sms_test_act_as(v_d);
    v_err := null;
    begin
      v_res := public.sms_claim_payment(v_d, 'TESTMTN0002');
    exception when others then
      v_err := sqlerrm;
    end;
    perform public.sms_test_check(
      '3d second account cannot claim a pending id',
      v_err = 'This transaction has already been used.',
      coalesce(v_err, 'no exception raised — d was allowed to squat on b''s claim')
    );

    -- The SMS arrives, from a number nobody has registered.
    perform public.sms_test_act_as(null);
    v_res := public.sms_record_payment(
      'mtn_momo', 'TESTMTN0002', 120000, '+237655000111', 'FRIEND OF B',
      null, now(), 'Vous avez recu 1200 XAF ...', 'MobileMoney'
    );
    perform public.sms_test_check('3e credited on arrival', v_res->>'status' = 'credited', v_res::text);
    perform public.sms_test_check('3f credited to b', (v_res->>'user_id')::uuid = v_b, v_res::text);

    select balance_cents into v_balance from wallets where user_id = v_b;
    perform public.sms_test_check('3g wallet is 1 200 FCFA', v_balance = 120000, v_balance::text);

    select status into v_err from sms_claims where user_id = v_b and transaction_id = 'TESTMTN0002';
    perform public.sms_test_check('3h claim marked matched', v_err = 'matched', v_err);

    v_passes := v_passes + 1;
  exception when others then
    v_failures := v_failures || ('TEST 3 (claim then SMS): ' || sqlerrm);
  end;


  -- ======================================================================
  -- 4. SMS first, claim afterwards (and id normalisation)
  -- ======================================================================
  begin
    perform public.sms_test_act_as(null);
    v_res := public.sms_record_payment(
      'orange_money', 'TESTORA0003', 75000, '+237655000222', 'FRIEND OF C',
      '+237699000002', now(), 'Transfert de ... reussi ...', 'OrangeMoney'
    );
    perform public.sms_test_check('4a parked as unmatched', v_res->>'status' = 'unmatched', v_res::text);

    -- The user types it in lower case with a stray space, as users do.
    perform public.sms_test_act_as(v_c);
    v_res := public.sms_claim_payment(v_c, '  testora0003 ');
    perform public.sms_test_check('4b claim credited', v_res->>'status' = 'credited', v_res::text);
    perform public.sms_test_check('4c amount came from the SMS', (v_res->>'amount_cents')::bigint = 75000, v_res::text);

    select balance_cents into v_balance from wallets where user_id = v_c;
    perform public.sms_test_check('4d wallet is 750 FCFA', v_balance = 75000, v_balance::text);

    select count(*) into v_n from deposits where user_id = v_c and method = 'orange_money' and status = 'approved';
    perform public.sms_test_check('4e one approved deposit', v_n = 1, v_n::text);

    v_passes := v_passes + 1;
  exception when others then
    v_failures := v_failures || ('TEST 4 (SMS then claim): ' || sqlerrm);
  end;


  -- ======================================================================
  -- 5. Two users, one transaction id: exactly one of them gets the money
  -- ======================================================================
  begin
    perform public.sms_test_act_as(null);
    v_res := public.sms_record_payment(
      'orange_money', 'TESTRACE0005', 200000, '+237655000333', 'FRIEND',
      '+237699000002', now(), 'Transfert de ... reussi ...', 'OrangeMoney'
    );
    perform public.sms_test_check('5a parked as unmatched', v_res->>'status' = 'unmatched', v_res::text);

    -- F gets there first.
    perform public.sms_test_act_as(v_f);
    v_res := public.sms_claim_payment(v_f, 'TESTRACE0005');
    perform public.sms_test_check('5b first claimant credited', v_res->>'status' = 'credited', v_res::text);

    -- G claims the same id. Must be refused.
    perform public.sms_test_act_as(v_g);
    v_err := null;
    begin
      v_res := public.sms_claim_payment(v_g, 'TESTRACE0005');
    exception when others then
      v_err := sqlerrm;
    end;
    perform public.sms_test_check(
      '5c second claimant refused', v_err = 'This transaction has already been used.',
      coalesce(v_err, 'no exception raised — G was NOT refused')
    );

    select * into v_payment from sms_payments where transaction_id = 'TESTRACE0005';
    perform public.sms_test_check('5d still credited to f', v_payment.matched_user_id = v_f);

    select count(*) into v_n from deposits where id = v_payment.deposit_id;
    perform public.sms_test_check('5e exactly one deposit row', v_n = 1, v_n::text);

    select count(*) into v_n from deposits where reference like '%TESTRACE0005%';
    perform public.sms_test_check('5f no duplicate deposit for the same id', v_n = 1, v_n::text);

    select count(*) into v_n from ledger_entries where ref_id = v_payment.deposit_id::text;
    perform public.sms_test_check('5g exactly one ledger entry', v_n = 1, v_n::text);

    select balance_cents into v_balance from wallets where user_id = v_f;
    perform public.sms_test_check('5h winner credited once', v_balance = 200000, v_balance::text);

    select balance_cents into v_balance from wallets where user_id = v_g;
    perform public.sms_test_check('5i loser wallet untouched', v_balance = 0, v_balance::text);

    select count(*) into v_n from deposits where user_id = v_g;
    perform public.sms_test_check('5j loser has no deposit', v_n = 0, v_n::text);

    select count(*) into v_n from ledger_entries where user_id = v_g;
    perform public.sms_test_check('5k loser has no ledger entry', v_n = 0, v_n::text);

    -- And a brand-new SMS can never re-credit it either.
    perform public.sms_test_act_as(null);
    v_res := public.sms_record_payment(
      'orange_money', 'TESTRACE0005', 200000, '+237655000333', 'FRIEND',
      '+237699000002', now(), 'duplicate delivery', 'OrangeMoney'
    );
    perform public.sms_test_check('5l re-delivery is a duplicate', v_res->>'status' = 'duplicate', v_res::text);

    select balance_cents into v_balance from wallets where user_id = v_f;
    perform public.sms_test_check('5m winner still credited once', v_balance = 200000, v_balance::text);

    v_passes := v_passes + 1;
  exception when others then
    v_failures := v_failures || ('TEST 5 (one id, two claimants): ' || sqlerrm);
  end;


  -- ======================================================================
  -- 6. Wallets agree with the ledger
  -- ======================================================================
  begin
    select count(*) into v_n
      from wallets w
     where w.user_id = any(v_users)
       and w.balance_cents is distinct from (
         select coalesce(sum(le.amount_cents), 0) from ledger_entries le where le.user_id = w.user_id
       );
    perform public.sms_test_check('6a every wallet equals its ledger sum', v_n = 0, v_n || ' wallet(s) disagree');

    -- Every credited payment points at a deposit of the same amount.
    select count(*) into v_n
      from sms_payments p
      join deposits d on d.id = p.deposit_id
     where p.transaction_id like 'TEST%'
       and (d.amount_cents <> p.amount_cents or d.status <> 'approved' or d.user_id <> p.matched_user_id);
    perform public.sms_test_check('6b deposits match their payments', v_n = 0, v_n::text);

    select count(*) into v_n
      from sms_payments p
     where p.transaction_id like 'TEST%' and p.status = 'credited'
       and (p.deposit_id is null or p.matched_user_id is null or p.credited_at is null);
    perform public.sms_test_check('6c credited payments are fully linked', v_n = 0, v_n::text);

    v_passes := v_passes + 1;
  exception when others then
    v_failures := v_failures || ('TEST 6 (wallet vs ledger): ' || sqlerrm);
  end;


  -- ======================================================================
  -- 7. Rate limit: 10 attempts an hour, the 11th is refused
  -- ======================================================================
  begin
    perform public.sms_test_act_as(v_e);

    for v_i in 1..10 loop
      v_res := public.sms_claim_payment(v_e, 'TESTGUESS' || lpad(v_i::text, 4, '0'));
      perform public.sms_test_check(
        '7a attempt ' || v_i || ' allowed', v_res->>'status' = 'pending', v_res::text
      );
    end loop;

    select count(*) into v_n from sms_claim_attempts
     where user_id = v_e and created_at > now() - interval '1 hour';
    perform public.sms_test_check('7b ten attempts logged', v_n = 10, v_n::text);

    v_err := null;
    begin
      v_res := public.sms_claim_payment(v_e, 'TESTGUESS0011');
    exception when others then
      v_err := sqlerrm;
    end;
    perform public.sms_test_check(
      '7c eleventh attempt refused', v_err = 'Too many attempts. Please wait and try again.',
      coalesce(v_err, 'no exception raised — the rate limit did NOT trigger')
    );

    select count(*) into v_n from sms_claims where user_id = v_e and transaction_id = 'TESTGUESS0011';
    perform public.sms_test_check('7d blocked claim was not stored', v_n = 0, v_n::text);

    v_passes := v_passes + 1;
  exception when others then
    v_failures := v_failures || ('TEST 7 (rate limit): ' || sqlerrm);
  end;


  -- ======================================================================
  -- Cleanup — order matters because of the foreign keys
  -- ======================================================================
  delete from audit_logs
   where action = 'sms_deposit_credited'
     and created_at >= v_started
     and target_id in (select id::text from sms_payments where transaction_id like 'TEST%');

  delete from sms_claims where transaction_id like 'TEST%' or user_id = any(v_users);
  delete from sms_claim_attempts where user_id = any(v_users);
  delete from sms_payments where transaction_id like 'TEST%';
  delete from ledger_entries where user_id = any(v_users);
  delete from deposits where user_id = any(v_users);
  delete from auth.users where id = any(v_users);   -- cascades profiles + wallets


  -- ======================================================================
  -- Summary
  -- ======================================================================
  raise notice '';
  raise notice '================ sms_payments test summary ================';
  if array_length(v_failures, 1) is null then
    raise notice '  ALL TESTS PASSED  (% of 7 scenarios)', v_passes;
  else
    raise notice '  % of 7 scenarios passed, % FAILED:', v_passes, array_length(v_failures, 1);
    for v_i in 1..array_length(v_failures, 1) loop
      raise notice '    x %', v_failures[v_i];
    end loop;
  end if;
  raise notice '===========================================================';
  raise notice '';

  if array_length(v_failures, 1) is not null then
    raise exception 'sms_payments tests failed — see the notices above.';
  end if;
end;
$outer$;


-- ------------------------------------------------------------ teardown --
drop function if exists public.sms_test_make_user(text, text);
drop function if exists public.sms_test_act_as(uuid);
drop function if exists public.sms_test_check(text, boolean, text);
