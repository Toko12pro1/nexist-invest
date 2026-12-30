-- Referral programme (0019): invite codes at sign-up, qualification on the first
-- credited deposit of at least the minimum (any time; a smaller deposit before
-- it neither qualifies nor disqualifies), the payer-number anti-fraud check,
-- customer and ambassador rewards (never paid twice), the admin RPCs and the
-- ambassador withdrawal waiver.
begin;
\ir _helpers.psql
select no_plan();

-- Sign-up through the invite link: the register page sends the code as
-- raw_user_meta_data.ref, exactly as tests.create_user sends phone and name.
create function tests.signup(p_name text, p_phone text, p_ref text, p_full_name text default null)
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
    tests.phone_email(p_phone), '',
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('phone', p_phone, 'full_name', coalesce(p_full_name, 'Test ' || p_name), 'ref', p_ref)
  );
  return v_id;
end;
$$;

-- An SMS payment credited the way every SMS path credits it (sms_credit_payment).
create function tests.sms_deposit(p_user uuid, p_cents bigint, p_payer text)
returns jsonb
language plpgsql
as $$
declare
  v_payment uuid;
begin
  insert into public.sms_payments (provider, transaction_id, amount_cents, payer_msisdn)
  values ('mtn_momo', 'REF' || upper(replace(gen_random_uuid()::text, '-', '')), p_cents, p_payer)
  returning id into v_payment;
  return public.sms_credit_payment(v_payment, p_user);
end;
$$;

create function tests.code_of(p_name text)
returns text
language sql
as $$
  select referral_code from public.profiles where id = tests.id(p_name);
$$;

create function tests.qualified(p_name text)
returns boolean
language sql
as $$
  select referral_qualified_at is not null from public.profiles where id = tests.id(p_name);
$$;

-- A refusal as the app sees it (supabase-js error.message / hint / details).
create function tests.refusal(p_sql text)
returns jsonb
language plpgsql
as $$
declare
  v_message text;
  v_hint text;
  v_detail text;
  v_state text;
begin
  execute p_sql;
  return jsonb_build_object('status', 'ok');
exception when others then
  get stacked diagnostics v_message = message_text, v_hint = pg_exception_hint,
                          v_detail = pg_exception_detail, v_state = returned_sqlstate;
  return jsonb_build_object('error', v_message, 'hint', nullif(v_hint, ''),
                            'detail', nullif(v_detail, ''), 'sqlstate', v_state);
end;
$$;

-- Start of today in Cameroon, the boundary of the per-account daily cap.
create function tests.douala_day_start()
returns timestamptz
language sql
stable
as $$
  select date_trunc('day', now() at time zone 'Africa/Douala') at time zone 'Africa/Douala';
$$;

grant execute on all functions in schema tests to anon, authenticated, service_role;

-- Known settings (the defaults) and withdrawal rules: 500 FCFA minimum, no fee.
update public.feature_flags set enabled = true where key = 'withdrawals_enabled';
update public.withdrawal_rules
   set min_cents = 50000, max_cents = 100000000, fee_bps = 0, flat_fee_cents = 0,
       lock_days = 0, kyc_threshold_cents = 0, allowed_weekdays = '{1,2,3,4,5,6,7}',
       open_time = null, close_time = null
 where id = 1;

do $$
begin
  perform tests.create_user('ref',   '+237690019000');          -- a customer who invites
  perform tests.create_user('amb',   '+237690019500');          -- becomes an ambassador
  perform tests.create_user('loner', '+237690019998');          -- nobody invited him
  perform tests.create_user('admin', '+237690019999', true);
end $$;


-- ------------------------------------------------------------ settings ------

select results_eq(
  $$ select customer_enabled, customer_block_size, customer_reward_cents, customer_repeat,
            ambassador_enabled, ambassador_block_size, ambassador_reward_cents, ambassador_repeat,
            qualifying_deposit_min_cents
       from public.referral_settings $$,
  $$ values (true, 10, 150000::bigint, false, true, 5, 70000::bigint, true, 200000::bigint) $$,
  'settings: one row with the owner''s defaults (10 x 1 500 FCFA once; 5 x 700 FCFA repeating; 2 000 FCFA deposit)');


-- --------------------------------------------------------------- codes ------

select ok(tests.code_of('ref') ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$'
          and tests.code_of('amb') ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$'
          and tests.code_of('admin') ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$',
  'codes: every new profile gets 8 characters without I, O, 0 or 1');
select is((select count(distinct referral_code)::int from public.profiles), (select count(*)::int from public.profiles),
  'codes: all different');
select throws_ok(
  $$ update public.profiles set referral_code = tests.code_of('ref') where id = tests.id('amb') $$,
  '23505', null, 'codes: two accounts can never share a code');
select throws_ok(
  $$ update public.profiles set referral_code = 'ab' where id = tests.id('amb') $$,
  '23514', null, 'codes: a malformed code is refused by the table itself');


-- -------------------------------------------------------------- sign-up -----

do $$
begin
  -- R's twelve members, typed in lower case with spaces.
  for i in 1..12 loop
    perform tests.signup('m' || i, '+2376900191' || lpad(i::text, 2, '0'),
                         ' ' || lower(tests.code_of('ref')) || ' ',
                         case when i = 1 then 'Marie Claire Ndzi' end);
  end loop;
  perform tests.signup('unknown', '+237690019801', 'ZZZZ9999');
  perform tests.signup('empty',   '+237690019802', '');
  perform tests.signup('garbage', '+237690019803', 'x!');
  perform tests.signup('noref',   '+237690019804', null);
  -- Distinct join times so "newest first" can be checked: m12 newest, m1 oldest.
  for i in 1..12 loop
    update public.profiles set created_at = now() - make_interval(mins => 13 - i) where id = tests.id('m' || i);
  end loop;
end $$;

select results_eq(
  $$ select referred_by, referred_at is not null from public.profiles where id = tests.id('m1') $$,
  $$ values (tests.id('ref'), true) $$,
  'sign-up: a valid code (any case, with spaces) links the member to the referrer');
select is((select count(*)::int from public.profiles where referred_by = tests.id('ref')), 12,
  'sign-up: all twelve members are linked');
select results_eq(
  $$ select count(*)::int, count(referred_by)::int from public.profiles
      where id in (tests.id('unknown'), tests.id('empty'), tests.id('garbage'), tests.id('noref')) $$,
  $$ values (4, 0) $$,
  'sign-up: an unknown, empty, malformed or missing code is ignored and the account is still created');
select is((select count(*)::int from public.wallets
            where user_id in (tests.id('unknown'), tests.id('empty'), tests.id('garbage'), tests.id('noref'))), 4,
  'sign-up: those accounts get their wallet as usual');

-- Self-referral: a profile can never point at itself.
do $$
begin
  perform tests.create_user('selfie', '+237690019805');
  delete from public.profiles where id = tests.id('selfie');
end $$;
select throws_ok(
  $$ insert into public.profiles (id, email, phone, referred_by)
     values (tests.id('selfie'), 'selfie@test', '+237690019805', tests.id('selfie')) $$,
  '23514', null, 'sign-up: a profile cannot be its own referrer');

-- Deleting a referrer's account only clears the link of the people they invited.
do $$
begin
  perform tests.create_user('tmp_ref', '+237690019806');
  perform tests.signup('tmp_m', '+237690019807', tests.code_of('tmp_ref'));
end $$;
select is((select referred_by from public.profiles where id = tests.id('tmp_m')), tests.id('tmp_ref'),
  'delete: tmp_m was invited by tmp_ref');
select lives_ok($$ delete from auth.users where id = tests.id('tmp_ref') $$,
  'delete: a referrer''s account can still be deleted');
select results_eq(
  $$ select referred_by, referred_at is not null from public.profiles where id = tests.id('tmp_m') $$,
  $$ values (null::uuid, true) $$,
  'delete: the member stays, without a referrer');


-- ----------------------------------------- nobody edits referral columns ----

select tests.authenticate_as(tests.id('m1'));
select tests.try_exec($$ update public.profiles
                            set referred_by = null, referral_code = 'MINE1234',
                                referral_qualified_at = now(), role = 'ambassador',
                                withdrawal_max_cents = 999999999, withdrawal_daily_max_cents = 999999999,
                                ambassador_block_size = 1, ambassador_reward_cents = 10000000
                          where id = tests.id('m1') $$) as edit_attempt \gset
-- (\gset keeps try_exec's "ok" off stdout, where pg_prove would read it as a test line.)
select throws_ok(
  $$ insert into public.withdrawal_block_notes (user_id, reason) values (tests.id('m1'), 'x') $$,
  '42501', null, 'user: cannot write a withdrawal block note');
select throws_ok(
  $$ insert into public.referral_rewards (referrer_id, kind, block_no, qualified_count, amount_cents)
     values (tests.id('m1'), 'customer', 1, 10, 150000) $$,
  '42501', null, 'user: cannot write a reward');
select throws_ok(
  $$ update public.referral_settings set customer_reward_cents = 10000000 $$,
  '42501', null, 'user: cannot change the settings');
select tests.as_owner();
select results_eq(
  $$ select referred_by, referral_code <> 'MINE1234', referral_qualified_at, role
       from public.profiles where id = tests.id('m1') $$,
  $$ values (tests.id('ref'), true, null::timestamptz, 'user'::text) $$,
  'user: her own update changes neither her referrer, code, qualification nor role');
select results_eq(
  $$ select withdrawals_blocked, withdrawal_max_cents, withdrawal_daily_max_cents, ambassador_block_size, ambassador_reward_cents
       from public.profiles where id = tests.id('m1') $$,
  $$ values (false, null::bigint, null::bigint, null::integer, null::bigint) $$,
  'user: nor her withdrawal limits or ambassador terms');

select tests.authenticate_as(tests.id('admin'));
select throws_ok(
  $$ update public.profiles set referred_by = tests.id('amb') where id = tests.id('m1') $$,
  'P0001', 'Referral links cannot be changed.',
  'admin: a direct update cannot move a member to another referrer');
select throws_ok(
  $$ update public.profiles set referral_code = 'DIRECT01' where id = tests.id('m1') $$,
  'P0001', 'Referral codes and qualifications change only through the referral functions.',
  'admin: a direct update cannot change a code (admin_set_referral_code does)');
select throws_ok(
  $$ update public.profiles set referral_qualified_at = now() where id = tests.id('m1') $$,
  'P0001', 'Referral codes and qualifications change only through the referral functions.',
  'admin: a direct update cannot qualify a member');
select throws_ok(
  $$ update public.profiles set withdrawals_blocked = true where id = tests.id('m1') $$,
  'P0001', 'Withdrawal limits and ambassador terms change only through the admin functions.',
  'admin: a direct update cannot block withdrawals (admin_set_withdrawal_limits does, audited)');
select throws_ok(
  $$ update public.profiles set withdrawal_max_cents = 1, withdrawal_daily_max_cents = 1 where id = tests.id('m1') $$,
  'P0001', 'Withdrawal limits and ambassador terms change only through the admin functions.',
  'admin: a direct update cannot set withdrawal limits');
select throws_ok(
  $$ update public.profiles set ambassador_block_size = 1, ambassador_reward_cents = 10000000 where id = tests.id('amb') $$,
  'P0001', 'Withdrawal limits and ambassador terms change only through the admin functions.',
  'admin: a direct update cannot set an ambassador''s terms');
select lives_ok(
  $$ update public.profiles set frozen = false, kyc_status = 'none' where id = tests.id('m1') $$,
  'admin: other direct profile updates (frozen, KYC) still work');
select tests.as_owner();
select throws_ok(
  $$ update public.profiles set referred_by = null where id = tests.id('m1') $$,
  'P0001', 'Referral links cannot be changed.',
  'owner: not even the database owner unlinks a member by hand');
select throws_ok(
  $$ update public.profiles set role = 'superuser' where id = tests.id('m1') $$,
  '23514', null, 'roles: only user, admin and ambassador exist');


-- --------------------------------------------------------- qualification ----

-- m1: 1 000 FCFA first (below the minimum), then 2 000 FCFA, both from her own number.
select tests.sms_deposit(tests.id('m1'), 100000, '+237690019101') as r \gset
select tests.status_is(:'r', 'credited', 'deposit: m1''s 1 000 FCFA SMS payment is credited as usual');
select is(tests.qualified('m1'), false, 'qualification: a deposit below 2 000 FCFA does not qualify');
select tests.sms_deposit(tests.id('m1'), 200000, '+237690019101') as r \gset
select is(tests.qualified('m1'), true, 'qualification: a later deposit of 2 000 FCFA does');
select is((select referral_payer_msisdn from public.profiles where id = tests.id('m1')), '+237690019101',
  'qualification: the payer number is kept for the anti-fraud check');

-- m2: paid from the referrer's phone, then from m1's number, then a manual deposit.
select tests.sms_deposit(tests.id('m2'), 250000, '+237690019000') as r \gset
select tests.status_is(:'r', 'credited', 'anti-fraud: the payment itself is still credited to m2');
select is(tests.qualified('m2'), false, 'anti-fraud: a deposit paid from the referrer''s phone does not qualify');
select tests.sms_deposit(tests.id('m2'), 300000, '+237690019101') as r \gset
select is(tests.qualified('m2'), false,
  'anti-fraud: a deposit from the number another qualified member used does not qualify');
select results_eq(
  $$ select reason from public.audit_logs
      where action = 'referral_not_qualified' and target_id = tests.id('m2')::text order by id $$,
  $$ values ('payer_is_referrer'::text), ('payer_already_used'::text) $$,
  'anti-fraud: both refusals are in the audit log (the member is told nothing)');

insert into public.deposits (id, user_id, amount_cents, method, reference, status)
values (tests.new_id('dep_m2'), tests.id('m2'), 200000, 'mtn_momo', 'MANUAL-REF-M2', 'pending');
select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ select public.approve_deposit(tests.id('dep_m2')) $$,
  'manual: admin approves a 2 000 FCFA deposit for m2');
select lives_ok($$ select public.admin_adjust_balance(tests.id('m3'), 500000, 'goodwill') $$,
  'adjustment: admin adds 5 000 FCFA to m3');
select tests.as_owner();
select is(tests.qualified('m2'), true, 'qualification: an approved manual deposit qualifies (no payer number to check)');
select is(tests.qualified('m3'), false, 'qualification: an admin balance adjustment is not a deposit');

select tests.sms_deposit(tests.id('loner'), 500000, '+237690019998') as r \gset
select tests.status_is(:'r', 'credited', 'not referred: a deposit of somebody nobody invited is credited as usual');
select is((select count(*)::int from public.audit_logs where action like 'referral%' and target_id = tests.id('loner')::text), 0,
  'not referred: and leaves no referral trace');

select is(tests.balance(tests.id('ref')), 0::bigint, 'referrer: 2 qualified members, no reward yet');

select tests.authenticate_as(tests.id('ref'));
select is(public.get_my_referral_summary(tests.id('ref')),
  jsonb_build_object('code', tests.code_of('ref'), 'role', 'user', 'program_enabled', true,
                     'block_size', 10, 'reward_cents', 150000, 'repeat', false,
                     'invited_count', 12, 'qualified_count', 2, 'rewards_count', 0,
                     'rewards_total_cents', 0, 'next_reward_at', 10, 'min_deposit_cents', 200000),
  'summary: 12 invited, 2 qualified, the 1 500 FCFA reward comes at 10');
select tests.as_owner();


-- ----------------------------------------------- customer reward at 10 ------

do $$
begin
  for i in 3..9 loop
    perform tests.sms_deposit(tests.id('m' || i), 200000, '+2376900191' || lpad(i::text, 2, '0'));
  end loop;
end $$;
select is((select count(*)::int from public.profiles where referred_by = tests.id('ref') and referral_qualified_at is not null), 9,
  'customer: 9 qualified members');
select is(tests.balance(tests.id('ref')), 0::bigint, 'customer: nothing at 9');

select tests.sms_deposit(tests.id('m10'), 200000, '+237690019110') as r \gset
select tests.status_is(:'r', 'credited', 'customer: the 10th member''s deposit is credited to the member');
select is(tests.balance(tests.id('ref')), 150000::bigint, 'customer: the 10th qualified member pays the referrer 1 500 FCFA at once');
select results_eq(
  $$ select kind, block_no, qualified_count, amount_cents from public.referral_rewards where referrer_id = tests.id('ref') $$,
  $$ values ('customer'::text, 1, 10, 150000::bigint) $$,
  'customer: one reward recorded (block 1 at 10 members)');
select results_eq(
  $$ select l.amount_cents, l.balance_after_cents, l.ref_type, l.ref_id
       from public.ledger_entries l where l.user_id = tests.id('ref') $$,
  $$ select 150000::bigint, 150000::bigint, 'referral_rewards'::text, r.id::text
       from public.referral_rewards r where r.referrer_id = tests.id('ref') $$,
  'customer: one referral_reward ledger entry pointing at the reward');
select is((select entry_type from public.ledger_entries where user_id = tests.id('ref')), 'referral_reward',
  'customer: the ledger entry type is referral_reward');

-- Never twice: run every step of the qualification path again.
select is(public.referral_qualify(tests.id('m10'), null, 200000, '+237690019110') ->> 'status', 'already_qualified',
  'never twice: qualifying the same member again does nothing');
select lives_ok(
  $$ select public.referral_on_deposit(tests.id('m10'), null, 200000, '+237690019110') $$,
  'never twice: the deposit hook can run again');
select is(public.referral_pay_due(tests.id('ref')), null::jsonb, 'never twice: paying the referrer again finds nothing due');
select is(public.referral_pay_due(tests.id('ref')), null::jsonb, 'never twice: and a second time too');
select is(tests.balance(tests.id('ref')), 150000::bigint, 'never twice: still exactly 1 500 FCFA');
select throws_ok(
  $$ insert into public.referral_rewards (referrer_id, kind, block_no, qualified_count, amount_cents)
     values (tests.id('ref'), 'customer', 1, 10, 150000) $$,
  '23505', null, 'never twice: the table refuses a second reward for the same block');

-- Repeat off (default): once only, whatever the block size.
select tests.authenticate_as(tests.id('admin'));
select lives_ok(
  $$ select public.admin_update_referral_settings(true, 1, 150000, false, true, 5, 70000, true, 200000) $$,
  'admin: customer blocks of 1 member, repeat still off');
select tests.as_owner();
select tests.sms_deposit(tests.id('m11'), 200000, '+237690019111') as r \gset
select is(tests.qualified('m11'), true, 'customer: m11 qualifies');
select is(tests.balance(tests.id('ref')), 150000::bigint, 'customer: repeat off = no second reward');
select tests.authenticate_as(tests.id('ref'));
select is(public.get_my_referral_summary(tests.id('ref')) -> 'next_reward_at', 'null'::jsonb,
  'summary: no further reward once a customer has had theirs (repeat off)');
select tests.as_owner();

-- Repeat on, blocks of 2: counted from the last reward (10 members), the 12th
-- member completes the next block.
select tests.authenticate_as(tests.id('admin'));
select lives_ok(
  $$ select public.admin_update_referral_settings(true, 2, 150000, true, true, 5, 70000, true, 200000) $$,
  'admin: customer blocks of 2, repeat on');
select tests.as_owner();
select tests.sms_deposit(tests.id('m12'), 200000, '+237690019112') as r \gset
select is(tests.balance(tests.id('ref')), 300000::bigint, 'customer: repeat on = another 1 500 FCFA (12 - 10 = one block of 2)');
select results_eq(
  $$ select block_no, qualified_count from public.referral_rewards where referrer_id = tests.id('ref') order by block_no $$,
  $$ values (1, 10), (2, 12) $$,
  'customer: reward 2 recorded at 12 members');
select tests.authenticate_as(tests.id('ref'));
select is(public.get_my_referral_summary(tests.id('ref')),
  jsonb_build_object('code', tests.code_of('ref'), 'role', 'user', 'program_enabled', true,
                     'block_size', 2, 'reward_cents', 150000, 'repeat', true,
                     'invited_count', 12, 'qualified_count', 12, 'rewards_count', 2,
                     'rewards_total_cents', 300000, 'next_reward_at', 14, 'min_deposit_cents', 200000),
  'summary: 2 rewards, 3 000 FCFA, the next at 14');
select results_eq(
  $$ select kind, block_no, qualified_count, amount_cents from public.get_my_referral_rewards(tests.id('ref')) $$,
  $$ values ('customer'::text, 2, 12, 150000::bigint), ('customer'::text, 1, 10, 150000::bigint) $$,
  'get_my_referral_rewards: newest first');
select results_eq(
  $$ select member_label, phone_masked, qualified_at is not null
       from public.get_my_referrals(tests.id('ref')) order by joined_at limit 2 $$,
  $$ values ('Marie'::text, '+237 6•• ••• •01'::text, true), ('Test'::text, '+237 6•• ••• •02'::text, true) $$,
  'get_my_referrals: first name only and a masked number');
select is((select phone_masked from public.get_my_referrals(tests.id('ref')) limit 1), '+237 6•• ••• •12',
  'get_my_referrals: newest member first');
select is((select count(*)::int from public.get_my_referrals(tests.id('ref'))), 12, 'get_my_referrals: all twelve');
select tests.as_owner();

-- Back to the defaults.
select tests.authenticate_as(tests.id('admin'));
select lives_ok(
  $$ select public.admin_update_referral_settings(true, 10, 150000, false, true, 5, 70000, true, 200000) $$,
  'admin: back to the default settings');
select tests.as_owner();


-- ------------------------------------------------------------ ambassador ----

select tests.authenticate_as(tests.id('admin'));
select tests.try_jsonb($$ select public.admin_set_ambassador('6 90 01 95 00', true, 'amb 2027') $$) as r \gset
select tests.as_owner();
select is(:'r'::jsonb, jsonb_build_object('user_id', tests.id('amb'), 'role', 'ambassador', 'referral_code', 'AMB2027'),
  'ambassador: found by national number, made ambassador, custom code AMB2027');
select results_eq(
  $$ select role, referral_code, ambassador_since is not null from public.profiles where id = tests.id('amb') $$,
  $$ values ('ambassador'::text, 'AMB2027'::text, true) $$,
  'ambassador: the role, the code and the date are stored');
select is((select count(*)::int from public.audit_logs where action = 'set_ambassador' and target_id = tests.id('amb')::text), 1,
  'ambassador: the change is audited');

do $$
begin
  for i in 1..11 loop
    perform tests.signup('a' || i, '+2376900196' || lpad(i::text, 2, '0'), 'amb2027');
  end loop;
  for i in 1..4 loop
    perform tests.sms_deposit(tests.id('a' || i), 200000, '+2376900196' || lpad(i::text, 2, '0'));
  end loop;
end $$;
select is(tests.balance(tests.id('amb')), 0::bigint, 'ambassador: nothing at 4');
select tests.sms_deposit(tests.id('a5'), 200000, '+237690019605') as r \gset
select is(tests.balance(tests.id('amb')), 70000::bigint, 'ambassador: 700 FCFA at 5');
do $$
begin
  for i in 6..9 loop
    perform tests.sms_deposit(tests.id('a' || i), 200000, '+2376900196' || lpad(i::text, 2, '0'));
  end loop;
end $$;
select is(tests.balance(tests.id('amb')), 70000::bigint, 'ambassador: nothing more at 9');
select tests.sms_deposit(tests.id('a10'), 200000, '+237690019610') as r \gset
select is(tests.balance(tests.id('amb')), 140000::bigint, 'ambassador: another 700 FCFA at 10 (every 5)');
select results_eq(
  $$ select kind, block_no, qualified_count, amount_cents from public.referral_rewards
      where referrer_id = tests.id('amb') order by block_no $$,
  $$ values ('ambassador'::text, 1, 5, 70000::bigint), ('ambassador'::text, 2, 10, 70000::bigint) $$,
  'ambassador: blocks 1 and 2 recorded');
select tests.authenticate_as(tests.id('amb'));
select is(public.get_my_referral_summary(tests.id('amb')),
  jsonb_build_object('code', 'AMB2027', 'role', 'ambassador', 'program_enabled', true,
                     'block_size', 5, 'reward_cents', 70000, 'repeat', true,
                     'invited_count', 11, 'qualified_count', 10, 'rewards_count', 2,
                     'rewards_total_cents', 140000, 'next_reward_at', 15, 'min_deposit_cents', 200000),
  'summary: the ambassador sees their programme, the next reward at 15');
select tests.as_owner();

-- The programme switch: nothing is paid while the ambassador programme is off.
select tests.authenticate_as(tests.id('admin'));
select lives_ok(
  $$ select public.admin_update_referral_settings(true, 10, 150000, false, false, 1, 70000, true, 200000) $$,
  'admin: ambassador programme off (blocks of 1)');
select tests.as_owner();
select tests.sms_deposit(tests.id('a11'), 200000, '+237690019611') as r \gset
select is(tests.qualified('a11'), true, 'switch: the member still qualifies');
select is(tests.balance(tests.id('amb')), 140000::bigint, 'switch: no reward while the programme is off');
select tests.authenticate_as(tests.id('amb'));
select results_eq(
  $$ select (t.s->>'program_enabled')::boolean, t.s->'next_reward_at'
       from public.get_my_referral_summary(tests.id('amb')) as t(s) $$,
  $$ values (false, 'null'::jsonb) $$,
  'switch: the summary says the programme is off, no next reward');
select tests.as_owner();
select tests.authenticate_as(tests.id('admin'));
select lives_ok(
  $$ select public.admin_update_referral_settings(true, 10, 150000, false, true, 5, 70000, true, 200000) $$,
  'admin: back to the defaults');
select tests.as_owner();
select tests.authenticate_as(tests.id('amb'));
select is(public.get_my_referral_summary(tests.id('amb')) -> 'next_reward_at', '15'::jsonb,
  'switch: back on, the next reward is at 15 again');
select tests.as_owner();


-- ------------------------------------------------ ambassador's own terms ----

select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ select public.admin_set_ambassador_terms(tests.id('amb'), 2, 100000) $$,
  'terms: admin gives this ambassador 1 000 FCFA every 2 members');
select results_eq(
  $$ select custom_block_size, custom_reward_cents from public.admin_list_ambassadors() where user_id = tests.id('amb') $$,
  $$ values (2, 100000::bigint) $$,
  'terms: admin_list_ambassadors shows the custom terms');
select is((select count(*)::int from public.audit_logs where action = 'set_ambassador_terms'), 1, 'terms: audited');
select throws_ok($$ select public.admin_set_ambassador_terms(tests.id('ref'), 2, 100000) $$,
  'P0001', 'This account is not an ambassador.', 'terms: refused for a customer');
select throws_ok($$ select public.admin_set_ambassador_terms(tests.id('amb'), 0, null) $$,
  'P0001', 'A block is 1 to 1 000 qualified members.', 'terms: a block of 0 is refused');
select throws_ok($$ select public.admin_set_ambassador_terms(tests.id('amb'), 1001, null) $$,
  'P0001', 'A block is 1 to 1 000 qualified members.', 'terms: a block of 1 001 is refused');
select throws_ok($$ select public.admin_set_ambassador_terms(tests.id('amb'), null, -1) $$,
  'P0001', 'A reward is 0 to 100 000 FCFA.', 'terms: a negative reward is refused');
select throws_ok($$ select public.admin_set_ambassador_terms(tests.id('amb'), null, 10000001) $$,
  'P0001', 'A reward is 0 to 100 000 FCFA.', 'terms: a reward above 100 000 FCFA is refused');
select throws_ok($$ select public.admin_set_ambassador_terms(gen_random_uuid(), 2, 100000) $$,
  'P0001', 'User not found.', 'terms: unknown account');
select tests.as_owner();

select tests.authenticate_as(tests.id('amb'));
select results_eq(
  $$ select (t.s->>'block_size')::int, (t.s->>'reward_cents')::bigint, (t.s->>'next_reward_at')::int
       from public.get_my_referral_summary(tests.id('amb')) as t(s) $$,
  $$ values (2, 100000::bigint, 12) $$,
  'terms: the summary shows the ambassador''s own terms; the next reward 2 members after the last (10)');
select tests.as_owner();

do $$
begin
  perform tests.signup('a12', '+237690019612', 'AMB2027');
  perform tests.signup('a13', '+237690019613', 'AMB2027');
  perform tests.sms_deposit(tests.id('a12'), 200000, '+237690019612');
end $$;
select is(tests.balance(tests.id('amb')), 240000::bigint, 'terms: the 12th member pays the custom 1 000 FCFA');
select results_eq(
  $$ select block_no, qualified_count, amount_cents from public.referral_rewards
      where referrer_id = tests.id('amb') order by block_no $$,
  $$ values (1, 5, 70000::bigint), (2, 10, 70000::bigint), (3, 12, 100000::bigint) $$,
  'terms: rewards already paid stay as they were; reward 3 at the custom terms');

select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ select public.admin_set_ambassador_terms(tests.id('amb'), null, null) $$,
  'terms: admin resets the ambassador to the default terms');
select is(public.admin_get_user_limits(tests.id('amb')) - 'withdrawal_block_reason',
  jsonb_build_object('withdrawals_blocked', false, 'withdrawal_max_cents', null, 'withdrawal_daily_max_cents', null,
                     'ambassador_block_size', null, 'ambassador_reward_cents', null, 'role', 'ambassador'),
  'terms: admin_get_user_limits shows no custom terms any more');
select tests.as_owner();
select tests.authenticate_as(tests.id('amb'));
select results_eq(
  $$ select (t.s->>'block_size')::int, (t.s->>'reward_cents')::bigint, (t.s->>'next_reward_at')::int
       from public.get_my_referral_summary(tests.id('amb')) as t(s) $$,
  $$ values (5, 70000::bigint, 17) $$,
  'terms: back to 700 FCFA every 5, counted from the last reward (12 + 5)');
select tests.as_owner();
select tests.sms_deposit(tests.id('a13'), 200000, '+237690019613') as r \gset
select is(tests.balance(tests.id('amb')), 240000::bigint, 'terms: nothing at 13 with the default terms');


-- ------------------------------------------------------------ admin lists ---

select tests.authenticate_as(tests.id('admin'));
select results_eq(
  $$ select user_id, referral_code, invited_count, qualified_count, rewards_total_cents, balance_cents,
            became_ambassador_at is not null
       from public.admin_list_ambassadors() $$,
  $$ values (tests.id('amb'), 'AMB2027'::text, 13, 13, 240000::bigint, 240000::bigint, true) $$,
  'admin_list_ambassadors: the ambassador with counts, rewards and balance');
select results_eq(
  $$ select full_name, phone, qualified_at is not null, first_deposit_cents
       from public.admin_list_referrals(tests.id('ref')) where user_id in (tests.id('m1'), tests.id('m2'))
      order by joined_at $$,
  $$ values ('Marie Claire Ndzi'::text, '+237690019101'::text, true, 100000::bigint),
            ('Test m2'::text, '+237690019102'::text, true, 250000::bigint) $$,
  'admin_list_referrals: full names, numbers and the first deposit (not the qualifying one)');
select is((select count(*)::int from public.admin_list_referrals(tests.id('ref'))), 12, 'admin_list_referrals: all twelve');

-- admin_set_ambassador refusals.
select throws_ok($$ select public.admin_set_ambassador('+237690019999', true) $$,
  'P0001', 'An admin account cannot be an ambassador.', 'admin_set_ambassador: never touches an admin');
select throws_ok($$ select public.admin_set_ambassador('+237690000000', true) $$,
  'P0001', 'No account uses this phone number.', 'admin_set_ambassador: unknown number');
select throws_ok($$ select public.admin_set_ambassador('12', true) $$,
  'P0001', 'Enter a valid phone number, for example +237 6XX XXX XXX.', 'admin_set_ambassador: not a phone number');
select throws_ok($$ select public.admin_set_ambassador('+237690019998', true, 'AB') $$,
  'P0001', 'A referral code is 4 to 16 letters (A-Z) or digits.', 'admin_set_ambassador: a code too short');
select throws_ok($$ select public.admin_set_ambassador('+237690019998', true, 'AMB2027') $$,
  'P0001', 'This referral code is already used.', 'admin_set_ambassador: a code another account has');
select is((select role from public.profiles where id = tests.id('loner')), 'user',
  'admin_set_ambassador: a refused call changes nothing');

-- admin_set_referral_code.
select is(public.admin_set_referral_code(tests.id('loner'), 'nexis 01'), 'NEXIS01', 'admin_set_referral_code: a custom code');
select throws_ok($$ select public.admin_set_referral_code(tests.id('loner'), 'NEXIS-01') $$,
  'P0001', 'A referral code is 4 to 16 letters (A-Z) or digits.', 'admin_set_referral_code: only A-Z and 0-9');
select throws_ok($$ select public.admin_set_referral_code(tests.id('loner'), 'amb2027') $$,
  'P0001', 'This referral code is already used.', 'admin_set_referral_code: a code another account has');
select ok(public.admin_set_referral_code(tests.id('loner'), null) ~ '^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$',
  'admin_set_referral_code: no code = a new random one');
select is((select referred_by from public.profiles where id = tests.id('m1')), tests.id('ref'),
  'admin_set_referral_code: changing a code never moves existing members');

-- admin_update_referral_settings validation.
select throws_ok($$ select public.admin_update_referral_settings(true, 0, 150000, false, true, 5, 70000, true, 200000) $$,
  'P0001', 'A block is 1 to 1 000 qualified members.', 'settings: a block of 0 is refused');
select throws_ok($$ select public.admin_update_referral_settings(true, 10, 150000, false, true, 1001, 70000, true, 200000) $$,
  'P0001', 'A block is 1 to 1 000 qualified members.', 'settings: a block of 1 001 is refused');
select throws_ok($$ select public.admin_update_referral_settings(true, 10, -1, false, true, 5, 70000, true, 200000) $$,
  'P0001', 'A reward is 0 to 100 000 FCFA.', 'settings: a negative reward is refused');
select throws_ok($$ select public.admin_update_referral_settings(true, 10, 150000, false, true, 5, 10000001, true, 200000) $$,
  'P0001', 'A reward is 0 to 100 000 FCFA.', 'settings: a reward above 100 000 FCFA is refused');
select throws_ok($$ select public.admin_update_referral_settings(true, 10, 150000, false, true, 5, 70000, true, -1) $$,
  'P0001', 'The qualifying deposit cannot be negative.', 'settings: a negative minimum deposit is refused');
select throws_ok($$ select public.admin_update_referral_settings(null, 10, 150000, false, true, 5, 70000, true, 200000) $$,
  'P0001', 'Fill in every referral setting.', 'settings: a missing value is refused');
select tests.as_owner();
select results_eq(
  $$ select customer_block_size, ambassador_reward_cents, updated_by from public.referral_settings $$,
  $$ values (10, 70000::bigint, tests.id('admin')) $$,
  'settings: refused updates change nothing; the last update is attributed to the admin');
select cmp_ok((select count(*)::int from public.audit_logs where action = 'update_referral_settings'), '>=', 1,
  'settings: updates are audited');


-- -------------------------------------------------------- permissions -------

select tests.authenticate_as(tests.id('ref'));
select throws_ok($$ select public.get_my_referral_summary(tests.id('amb')) $$,
  'P0001', 'Not authorized.', 'get_my_referral_summary: another user''s id is refused');
select throws_ok($$ select * from public.get_my_referrals(tests.id('amb')) $$,
  'P0001', 'Not authorized.', 'get_my_referrals: another user''s id is refused');
select throws_ok($$ select * from public.get_my_referral_rewards(tests.id('amb')) $$,
  'P0001', 'Not authorized.', 'get_my_referral_rewards: another user''s id is refused');
select throws_ok($$ select * from public.admin_list_ambassadors() $$,
  'P0001', 'Not authorized.', 'admin_list_ambassadors: refused for a non-admin');
select throws_ok($$ select public.admin_set_ambassador('+237690019000', true) $$,
  'P0001', 'Not authorized.', 'admin_set_ambassador: refused for a non-admin (no self-promotion)');
select throws_ok($$ select public.admin_set_referral_code(tests.id('ref'), 'VIPCODE1') $$,
  'P0001', 'Not authorized.', 'admin_set_referral_code: refused for a non-admin');
select throws_ok($$ select public.admin_update_referral_settings(true, 1, 10000000, true, true, 1, 10000000, true, 0) $$,
  'P0001', 'Not authorized.', 'admin_update_referral_settings: refused for a non-admin');
select throws_ok($$ select * from public.admin_list_referrals(tests.id('ref')) $$,
  'P0001', 'Not authorized.', 'admin_list_referrals: refused for a non-admin');
select throws_ok($$ select public.admin_set_ambassador_terms(tests.id('amb'), 1, 10000000) $$,
  'P0001', 'Not authorized.', 'admin_set_ambassador_terms: refused for a non-admin');
select throws_ok($$ select public.admin_set_withdrawal_limits(tests.id('ref'), false, null, 999999999, null) $$,
  'P0001', 'Not authorized.', 'admin_set_withdrawal_limits: refused for a non-admin (no raising her own limits)');
select throws_ok($$ select public.admin_get_user_limits(tests.id('ref')) $$,
  'P0001', 'Not authorized.', 'admin_get_user_limits: refused for a non-admin');
select is(tests.visible_count('select * from public.withdrawal_block_notes'), 0::bigint,
  'withdrawal_block_notes: a user reads none');
select throws_ok($$ select public.referral_pay_due(tests.id('ref')) $$,
  '42501', null, 'referral_pay_due: a user cannot pay herself a reward');
select throws_ok($$ select public.referral_qualify(tests.id('m1'), null, 200000, null) $$,
  '42501', null, 'referral_qualify: internal');
select is((select count(*)::int from public.referral_rewards), 2,
  'referral_rewards: a customer reads only her own rewards');
select is((select count(*)::int from public.referral_settings), 1, 'referral_settings: readable by signed-in users');
select tests.as_owner();

select tests.as_anon();
select throws_ok($$ select public.get_my_referral_summary(tests.id('ref')) $$,
  '42501', null, 'anon: cannot call get_my_referral_summary');
select cmp_ok(tests.visible_count('select * from public.referral_rewards'), '<=', 0::bigint, 'anon: reads no rewards');
select tests.as_owner();

select is_empty(
  $$ select p.oid::regprocedure::text
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.proname in ('referral_new_code', 'referral_clean_code', 'referral_valid_code', 'referral_normalize_phone',
                          'referral_mask_phone', 'referral_program', 'referral_due_block', 'referral_pay_due',
                          'referral_qualify', 'referral_on_deposit', 'referral_next_reward_at',
                          'profiles_referral_defaults', 'profiles_referral_guard')
        and (has_function_privilege('authenticated', p.oid, 'execute')
             or has_function_privilege('anon', p.oid, 'execute')) $$,
  'privileges: no referral helper is executable by authenticated or anon');


-- --------------------------------------- admin-created ambassador account ---
-- The server route creates the auth user with the service role (phone e-mail,
-- user_metadata {phone, full_name}, no ref), then calls admin_set_ambassador
-- with the admin's session.

select lives_ok($$ select tests.create_user('newamb', '+237690019700') $$,
  'admin-created: the account is created like any sign-up, without an invite code');
select tests.authenticate_as(tests.id('admin'));
select tests.try_jsonb($$ select public.admin_set_ambassador('+237690019700', true, 'NEWAMB01') $$) as r \gset
select results_eq(
  $$ select user_id, referral_code, invited_count, became_ambassador_at is not null
       from public.admin_list_ambassadors() where user_id = tests.id('newamb') $$,
  $$ values (tests.id('newamb'), 'NEWAMB01'::text, 0, true) $$,
  'admin-created: listed as an ambassador straight away');
select tests.as_owner();
select is(:'r'::jsonb, jsonb_build_object('user_id', tests.id('newamb'), 'role', 'ambassador', 'referral_code', 'NEWAMB01'),
  'admin-created: made an ambassador at once, by its E.164 number, with a custom code');
select results_eq(
  $$ select role, referred_by, ambassador_since is not null from public.profiles where id = tests.id('newamb') $$,
  $$ values ('ambassador'::text, null::uuid, true) $$,
  'admin-created: role and date stored, nobody referred it');


-- ------------------------------------------------------------ withdrawals ---

select tests.authenticate_as(tests.id('amb'));
select lives_ok(
  $$ select public.request_withdrawal(tests.id('amb'), 100000, null, null, 'mtn_momo', null) $$,
  'withdrawal: an ambassador withdraws rewards without a deposit of their own');
select tests.as_owner();
select is(tests.balance(tests.id('amb')), 140000::bigint, 'withdrawal: 1 000 FCFA left the ambassador''s wallet');

select tests.authenticate_as(tests.id('ref'));
select throws_ok(
  $$ select public.request_withdrawal(tests.id('ref'), 100000, null, null, 'mtn_momo', null) $$,
  'P0001', 'Make a deposit before your first withdrawal.',
  'withdrawal: a customer with rewards but no deposit still gets deposit_required');
select tests.as_owner();

select tests.authenticate_as(tests.id('admin'));
select is((public.admin_set_ambassador('+237690019500', false)) ->> 'role', 'user',
  'ambassador off: back to a customer');
select tests.as_owner();
select results_eq(
  $$ select role, ambassador_since, referral_code from public.profiles where id = tests.id('amb') $$,
  $$ values ('user'::text, null::timestamptz, 'AMB2027'::text) $$,
  'ambassador off: no ambassador date, the code is kept');
select tests.authenticate_as(tests.id('amb'));
select throws_ok(
  $$ select public.request_withdrawal(tests.id('amb'), 50000, null, null, 'mtn_momo', null) $$,
  'P0001', 'Make a deposit before your first withdrawal.',
  'withdrawal: a former ambassador needs a deposit like any customer');
select tests.as_owner();


-- ------------------------------------------- per-account withdrawal limits --

-- Blocked: loner (a customer with a 5 000 FCFA deposit) and newamb (an ambassador).
select tests.authenticate_as(tests.id('admin'));
select lives_ok(
  $$ select public.admin_set_withdrawal_limits(tests.id('loner'), true, '  Same payer as three other accounts  ', null, null) $$,
  'limits: admin blocks loner''s withdrawals, with a reason');
select lives_ok(
  $$ select public.admin_set_withdrawal_limits(tests.id('newamb'), true, null, null, null) $$,
  'limits: and an ambassador''s, without one');
select is(public.admin_get_user_limits(tests.id('loner')),
  jsonb_build_object('withdrawals_blocked', true, 'withdrawal_block_reason', 'Same payer as three other accounts',
                     'withdrawal_max_cents', null, 'withdrawal_daily_max_cents', null,
                     'ambassador_block_size', null, 'ambassador_reward_cents', null, 'role', 'user'),
  'limits: admin_get_user_limits shows the block and the trimmed reason');
select throws_ok($$ select public.admin_get_user_limits(gen_random_uuid()) $$,
  'P0001', 'User not found.', 'admin_get_user_limits: unknown account');
select throws_ok($$ select public.admin_set_withdrawal_limits(tests.id('loner'), false, null, -1, null) $$,
  'P0001', 'A withdrawal limit cannot be negative.', 'limits: a negative maximum is refused');
select throws_ok($$ select public.admin_set_withdrawal_limits(tests.id('loner'), false, null, null, -1) $$,
  'P0001', 'A withdrawal limit cannot be negative.', 'limits: a negative daily maximum is refused');
select throws_ok($$ select public.admin_set_withdrawal_limits(tests.id('loner'), null, null, null, null) $$,
  'P0001', 'Choose whether withdrawals are blocked.', 'limits: blocked must be true or false');
select throws_ok($$ select public.admin_set_withdrawal_limits(gen_random_uuid(), false, null, null, null) $$,
  'P0001', 'User not found.', 'limits: unknown account');
select tests.as_owner();

select tests.authenticate_as(tests.id('loner'));
select tests.refusal($$ select public.request_withdrawal(tests.id('loner'), 100000, null, null, 'mtn_momo', null) $$) as r \gset
select is(tests.visible_count('select * from public.withdrawal_block_notes'), 0::bigint,
  'limits: the user cannot read the reason');
select tests.as_owner();
select is(:'r'::jsonb - 'detail',
  jsonb_build_object('error', 'Withdrawals are not available on this account. Please contact support.',
                     'hint', 'withdrawals_blocked', 'sqlstate', 'P0001'),
  'limits: a blocked customer cannot withdraw (hint withdrawals_blocked; the reason is not in the refusal)');
select tests.authenticate_as(tests.id('newamb'));
select tests.refusal($$ select public.request_withdrawal(tests.id('newamb'), 100000, null, null, 'mtn_momo', null) $$) as r \gset
select tests.as_owner();
select is(:'r'::jsonb ->> 'hint', 'withdrawals_blocked', 'limits: a blocked ambassador cannot withdraw either');

-- Per request and per day: loner may take 1 000 FCFA a request, 1 500 FCFA a day.
select tests.authenticate_as(tests.id('admin'));
select lives_ok(
  $$ select public.admin_set_withdrawal_limits(tests.id('loner'), false, null, 100000, 150000) $$,
  'limits: loner unblocked, at most 1 000 FCFA a request and 1 500 FCFA a day');
select tests.as_owner();
select results_eq(
  $$ select before_data->>'withdrawals_blocked', after_data->>'withdrawals_blocked',
            before_data->>'withdrawal_block_reason', after_data->>'withdrawal_daily_max_cents'
       from public.audit_logs where action = 'set_withdrawal_limits' and target_id = tests.id('loner')::text
      order by id desc limit 1 $$,
  $$ values ('true'::text, 'false'::text, 'Same payer as three other accounts'::text, '150000'::text) $$,
  'limits: every change is audited with before and after');

select tests.authenticate_as(tests.id('loner'));
select tests.refusal($$ select public.request_withdrawal(tests.id('loner'), 100001, null, null, 'mtn_momo', null) $$) as r \gset
select tests.as_owner();
select is(:'r'::jsonb - 'detail',
  jsonb_build_object('error', 'The most you can withdraw at once is 1000 FCFA.', 'hint', 'user_max_exceeded', 'sqlstate', 'P0001'),
  'limits: one cent over the account''s maximum is refused (hint user_max_exceeded)');
select is((:'r'::jsonb ->> 'detail')::jsonb, '{"limit_cents": 100000}'::jsonb,
  'limits: the detail carries the limit in cents');

-- The account's maximum replaces the global one: with a global maximum of
-- 800 FCFA, loner may still take her 1 000 FCFA.
update public.withdrawal_rules set max_cents = 80000 where id = 1;
select tests.authenticate_as(tests.id('loner'));
select lives_ok($$ select public.request_withdrawal(tests.id('loner'), 100000, null, null, 'mtn_momo', null) $$,
  'limits: exactly the account''s maximum is allowed, above a lower global maximum');
select tests.refusal($$ select public.request_withdrawal(tests.id('loner'), 60000, null, null, 'mtn_momo', null) $$) as r \gset
select tests.as_owner();
update public.withdrawal_rules set max_cents = 100000000 where id = 1;
select is(:'r'::jsonb - 'detail',
  jsonb_build_object('error', 'Your daily withdrawal limit is 1500 FCFA; 500 FCFA is left today.',
                     'hint', 'user_daily_max_exceeded', 'sqlstate', 'P0001'),
  'limits: 1 000 + 600 FCFA in one day is over 1 500 FCFA (hint user_daily_max_exceeded)');
select is((:'r'::jsonb ->> 'detail')::jsonb, '{"limit_cents": 150000, "remaining_cents": 50000}'::jsonb,
  'limits: the detail carries the daily limit and what is left, in cents');
select tests.authenticate_as(tests.id('loner'));
select lives_ok($$ select public.request_withdrawal(tests.id('loner'), 50000, null, null, 'mtn_momo', null) $$,
  'limits: what is left today can still be withdrawn');
select tests.as_owner();
select is(tests.balance(tests.id('loner')), 350000::bigint, 'limits: loner withdrew exactly 1 500 FCFA');

-- The Cameroon day: m1 (1 500 FCFA a day) paid 1 000 FCFA one second before
-- midnight in Douala and had 1 000 FCFA rejected today; neither counts. A
-- 1 000 FCFA request made at midnight does.
insert into public.withdrawals (user_id, amount_cents, fee_cents, net_cents, payout_method, payout_account, status, created_at)
values (tests.id('m1'), 100000, 0, 100000, 'mtn_momo', '+237690019101', 'paid', tests.douala_day_start() - interval '1 second'),
       (tests.id('m1'), 100000, 0, 100000, 'mtn_momo', '+237690019101', 'rejected', tests.douala_day_start()),
       (tests.id('m1'), 100000, 0, 100000, 'mtn_momo', '+237690019101', 'requested', tests.douala_day_start());
select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ select public.admin_set_withdrawal_limits(tests.id('m1'), false, null, null, 150000) $$,
  'limits: m1 may take 1 500 FCFA a day, no per-request limit of her own');
select tests.as_owner();
select tests.authenticate_as(tests.id('m1'));
select tests.refusal($$ select public.request_withdrawal(tests.id('m1'), 60000, null, null, 'mtn_momo', null) $$) as r \gset
select lives_ok($$ select public.request_withdrawal(tests.id('m1'), 50000, null, null, 'mtn_momo', null) $$,
  'day boundary: 500 FCFA more is fine (yesterday''s and the rejected request are not counted)');
select tests.as_owner();
select is((:'r'::jsonb ->> 'detail')::jsonb, '{"limit_cents": 150000, "remaining_cents": 50000}'::jsonb,
  'day boundary: only today''s requested 1 000 FCFA counts (500 FCFA left)');


-- -------------------------------------------------------- reconciliation ----

select is((select count(*)::int from public.audit_logs where action = 'referral_error'), 0,
  'no referral step failed');
select is_empty(
  $$ select * from tests.ledger_mismatches() $$,
  'reconciliation: every wallet equals its latest ledger balance and its ledger sum');

select * from finish();
rollback;
