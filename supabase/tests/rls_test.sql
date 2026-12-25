-- Row level security and function privileges across every migration.
begin;
\ir _helpers.psql
select no_plan();

do $$
begin
  perform tests.create_user('alice', '+237690006001');
  perform tests.create_user('bob',   '+237690006002');
  perform tests.create_user('admin', '+237690006099', true);
  perform tests.fund(tests.id('alice'), 100000);
  perform tests.fund(tests.id('bob'),   200000);
  insert into public.sms_payments (provider, transaction_id, amount_cents, payer_msisdn)
  values ('mtn_momo', 'RLS000001', 1000, '+237655006001');
  insert into public.machines (name, price_cents, rate_bps, period_days, active)
  values ('RLS active', 1000, 1, 1, true), ('RLS hidden', 1000, 1, 1, false);
end $$;


-- --------------------------------------------------------------- anon -------

select tests.as_anon();
select cmp_ok(tests.visible_count('select * from public.wallets'), '<=', 0::bigint, 'anon: reads no wallets');
select cmp_ok(tests.visible_count('select * from public.profiles'), '<=', 0::bigint, 'anon: reads no profiles');
select cmp_ok(tests.visible_count('select * from public.ledger_entries'), '<=', 0::bigint, 'anon: reads no ledger entries');
select cmp_ok(tests.visible_count('select * from public.deposits'), '<=', 0::bigint, 'anon: reads no deposits');
select cmp_ok(tests.visible_count('select * from public.withdrawals'), '<=', 0::bigint, 'anon: reads no withdrawals');
select cmp_ok(tests.visible_count('select * from public.sms_payments'), '<=', 0::bigint, 'anon: reads no SMS payments');
select cmp_ok(tests.visible_count('select * from public.sms_deposit_requests'), '<=', 0::bigint, 'anon: reads no deposit requests');
select cmp_ok(tests.visible_count('select * from public.audit_logs'), '<=', 0::bigint, 'anon: reads no audit logs');
select is(tests.visible_count($$ select * from public.machines where name like 'RLS %' $$), 1::bigint,
  'anon: sees active machines only (the public landing page list)');
select tests.as_owner();


-- ------------------------------------------------------------- a user -------

select tests.authenticate_as(tests.id('alice'));
select is(tests.visible_count('select * from public.wallets'), 1::bigint, 'user: sees exactly one wallet, her own');
select is(tests.visible_count(format('select * from public.wallets where user_id = %L', tests.id('bob'))), 0::bigint,
  'user: cannot read another user''s wallet');
select is(tests.visible_count(format('select * from public.ledger_entries where user_id = %L', tests.id('bob'))), 0::bigint,
  'user: cannot read another user''s ledger');
select is(tests.visible_count(format('select * from public.ledger_entries where user_id = %L', tests.id('alice'))), 1::bigint,
  'user: reads her own ledger');
select is(tests.visible_count('select * from public.profiles'), 1::bigint, 'user: sees only her own profile');
select is(tests.visible_count('select * from public.sms_payments'), 0::bigint,
  'user: sees no SMS payments (they hold other people''s numbers)');
select is(tests.visible_count($$ select * from public.machines where name like 'RLS %' $$), 1::bigint,
  'user: inactive machines are hidden');

-- Attempts to move money by hand. Their effect is checked below as the owner.
do $do$
begin
  perform tests.try_exec($q$ update public.wallets set balance_cents = 999999999 $q$);
  perform tests.try_exec($q$ update public.profiles set role = 'admin', frozen = false $q$);
  perform tests.try_exec($q$ delete from public.ledger_entries $q$);
end $do$;
select throws_ok(
  $$ insert into public.ledger_entries (user_id, amount_cents, balance_after_cents, entry_type)
     values (tests.id('alice'), 100000000, 100100000, 'deposit') $$,
  '42501', null, 'user: cannot write a ledger entry');
select throws_ok(
  $$ insert into public.wallets (user_id, balance_cents) values (gen_random_uuid(), 100000000) $$,
  '42501', null, 'user: cannot create a wallet');
select throws_ok(
  $$ insert into public.sms_payments (provider, transaction_id, amount_cents) values ('mtn_momo', 'SELFMADE01', 100000000) $$,
  '42501', null, 'user: cannot insert an SMS payment');
select throws_ok(
  $$ insert into public.user_machines (user_id, machine_id, price_paid_cents, rate_bps, period_days, term_cycles, next_payout_at)
     select tests.id('alice'), id, 1, 10000, 1, 1000, now() from public.machines where name = 'RLS active' $$,
  '42501', null, 'user: cannot give herself a machine');
select tests.as_owner();

select is(tests.balance(tests.id('alice')), 100000::bigint, 'user: her UPDATE on wallets changed nothing');
select is(tests.balance(tests.id('bob')), 200000::bigint, 'user: nor anybody else''s wallet');
select is((select role from public.profiles where id = tests.id('alice')), 'user', 'user: cannot make herself admin');
select is((select count(*)::int from public.ledger_entries), 2, 'user: cannot delete ledger entries');


-- --------------------------------------------------------------- admin ------

select tests.authenticate_as(tests.id('admin'));
select is(tests.visible_count(format('select * from public.wallets where user_id in (%L, %L)',
                                     tests.id('alice'), tests.id('bob'))), 2::bigint,
  'admin: reads every wallet');
select is(tests.visible_count($$ select * from public.sms_payments where transaction_id = 'RLS000001' $$), 1::bigint,
  'admin: reads SMS payments');
select tests.as_owner();


-- ---------------------------------------------------- function privileges ---

select ok(not has_function_privilege('authenticated', 'public.sms_credit_payment(uuid, uuid)', 'execute'),
  'privileges: authenticated cannot execute sms_credit_payment');
select ok(not has_function_privilege('authenticated', 'public.casino_net_loss_cents(uuid)', 'execute'),
  'privileges: authenticated cannot execute casino_net_loss_cents');
select ok(not has_function_privilege('authenticated', 'public.casino_preflight(uuid, uuid, bigint, text)', 'execute'),
  'privileges: authenticated cannot execute casino_preflight');
select is_empty(
  $$ select p.oid::regprocedure::text
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.proname in ('sms_credit_payment', 'sms_record_payment', 'sms_fulfil_deposit_request',
                          'sms_flag_stale_payments', 'sms_record_heartbeat',
                          'casino_preflight', 'casino_open_round', 'casino_pay_win', 'mines_lock_active',
                          'casino_net_loss_cents', 'casino_loss_limit_in_force')
        and (has_function_privilege('authenticated', p.oid, 'execute')
             or has_function_privilege('anon', p.oid, 'execute')) $$,
  'privileges: no internal helper is executable by authenticated or anon');
select is_empty(
  $$ select p.oid::regprocedure::text
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.prosecdef
        and p.proname not in ('is_admin', 'handle_new_user')
        and has_function_privilege('anon', p.oid, 'execute') $$,
  'privileges: anonymous visitors can execute no security-definer function (except is_admin)');
select is_empty(
  $$ select p.oid::regprocedure::text
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.prosecdef
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) as c where c like 'search_path=%') $$,
  'privileges: every security-definer function pins its search_path');
select ok(has_function_privilege('service_role',
            'public.sms_record_payment(text, text, bigint, text, text, text, timestamptz, text, text)', 'execute'),
  'privileges: the service role can record payment SMS');
select ok(has_function_privilege('authenticated', 'public.sms_open_deposit_request(uuid, text, bigint, text)', 'execute'),
  'privileges: signed-in users can open a deposit request');
select is_empty(
  $$ select c.relname from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and not c.relrowsecurity $$,
  'rls: every table in public has row level security enabled');

-- And behaviourally: a user cannot pay herself a casino win or credit an SMS.
select tests.authenticate_as(tests.id('alice'));
select throws_ok(
  $$ select public.casino_pay_win(tests.id('alice'), gen_random_uuid(), 100000000) $$,
  '42501', null, 'privileges: a user cannot call casino_pay_win to pay herself');
select throws_ok(
  $$ select public.sms_credit_payment((select gen_random_uuid()), tests.id('alice')) $$,
  '42501', null, 'privileges: a user cannot call sms_credit_payment');
select throws_ok(
  $$ select public.casino_preflight(tests.id('alice'), gen_random_uuid(), 100, 'x') $$,
  '42501', null, 'privileges: a user cannot call casino_preflight');
select tests.as_owner();
select is(tests.balance(tests.id('alice')), 100000::bigint, 'privileges: alice''s wallet is unchanged');

select * from finish();
rollback;
