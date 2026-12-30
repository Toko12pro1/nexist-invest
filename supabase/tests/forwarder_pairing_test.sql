-- "Connect a phone" pairing codes (0020): an admin creates a one-time code,
-- only its hash is stored, the service role redeems it once within 10
-- minutes, and guessing is rate-limited per hashed client address.
begin;
\ir _helpers.psql
select no_plan();

do $$
begin
  perform tests.create_user('alice',  '+237690020001');
  perform tests.create_user('admin',  '+237690020099', true);
  perform tests.create_user('admin2', '+237690020098', true);
end $$;


-- ------------------------------------------------------------ permissions ---

select tests.authenticate_as(tests.id('alice'));
select throws_ok($$ select public.admin_create_forwarder_pairing_code() $$, 'P0001', 'Not authorized.',
  'admin_create_forwarder_pairing_code: refused for a non-admin');
select throws_ok($$ select public.forwarder_redeem_pairing_code('ABCDEFGH', 'dev', 'ip') $$, '42501', null,
  'forwarder_redeem_pairing_code: a signed-in user cannot call it');
select is(tests.visible_count('select * from public.forwarder_pairing_codes'), -1::bigint,
  'forwarder_pairing_codes: a signed-in user has no access');
select is(tests.visible_count('select * from public.forwarder_pairing_attempts'), -1::bigint,
  'forwarder_pairing_attempts: a signed-in user has no access');

select tests.authenticate_as(tests.id('admin'));
select throws_ok($$ select public.forwarder_redeem_pairing_code('ABCDEFGH', 'dev', 'ip') $$, '42501', null,
  'forwarder_redeem_pairing_code: an admin session cannot call it either');
select is(tests.visible_count('select * from public.forwarder_pairing_codes'), -1::bigint,
  'forwarder_pairing_codes: not even an admin reads the table');

select tests.as_anon();
select throws_ok($$ select public.admin_create_forwarder_pairing_code() $$, '42501', null,
  'admin_create_forwarder_pairing_code: a visitor cannot call it');
select throws_ok($$ select public.forwarder_redeem_pairing_code('ABCDEFGH', 'dev', 'ip') $$, '42501', null,
  'forwarder_redeem_pairing_code: a visitor cannot call it');
select is(tests.visible_count('select * from public.forwarder_pairing_codes'), -1::bigint,
  'forwarder_pairing_codes: a visitor has no access');
select tests.as_owner();

select ok(has_function_privilege('service_role', 'public.forwarder_redeem_pairing_code(text, text, text)', 'execute'),
  'privileges: the service role (POST /api/sms/pair) can redeem');
select is_empty(
  $$ select p.oid::regprocedure::text
       from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and p.proname in ('forwarder_redeem_pairing_code', 'forwarder_pairing_new_code',
                          'forwarder_pairing_hash', 'forwarder_pairing_normalize')
        and (has_function_privilege('authenticated', p.oid, 'execute')
             or has_function_privilege('anon', p.oid, 'execute')) $$,
  'privileges: the redeem RPC and the code helpers are closed to authenticated and anon');


-- ------------------------------------------------------------ the code ------

select tests.authenticate_as(tests.id('admin'));
select public.admin_create_forwarder_pairing_code() as created \gset
select tests.as_owner();
select (:'created'::jsonb) ->> 'code' as code1, (:'created'::jsonb) ->> 'expires_at' as expires1 \gset

select ok(:'code1' ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$',
  'create: an 8-character code from the unambiguous alphabet');
select ok(not exists (
    select 1 from generate_series(1, 300) as g where public.forwarder_pairing_new_code() !~ '^[A-HJKMNP-Z2-9]{8}$'),
  'create: 300 more codes never use 0, O, 1, I or L');
select is(:'expires1'::timestamptz, now() + interval '10 minutes',
  'create: the code expires 10 minutes after it was made');
select is((select count(*)::int from public.forwarder_pairing_codes where code_hash = :'code1'), 0,
  'create: the code itself is not stored');
select is((select count(*)::int from public.forwarder_pairing_codes
            where code_hash = encode(sha256(convert_to(:'code1', 'UTF8')), 'hex')
              and created_by = tests.id('admin') and used_at is null),
  1, 'create: its SHA-256 is stored, with the admin who made it');
select is((select count(*)::int from public.audit_logs
            where action = 'create_forwarder_pairing_code' and admin_id = tests.id('admin')),
  1, 'create: written to audit_logs');


-- ------------------------------------------------ a new code ends the old ---

select tests.authenticate_as(tests.id('admin2'));
select (public.admin_create_forwarder_pairing_code()) ->> 'code' as other_admin_code \gset
select tests.authenticate_as(tests.id('admin'));
select (public.admin_create_forwarder_pairing_code()) ->> 'code' as code2 \gset
select tests.as_owner();

select isnt(:'code2'::text, :'code1'::text, 'create again: a different code');
select tests.as_service_role();
select public.forwarder_redeem_pairing_code(:'code1', 'phone-old', 'ip-a') as r_old \gset
select tests.as_owner();
select tests.field_is(:'r_old', 'error', 'expired', 'create again: the previous unused code no longer works');


-- ------------------------------------------------------------ redeem --------

select tests.as_service_role();
-- Typed loosely: lower case, a dash and spaces.
select public.forwarder_redeem_pairing_code(
  ' ' || lower(substr(:'code2', 1, 4)) || '-' || lower(substr(:'code2', 5, 2)) || ' ' || lower(substr(:'code2', 7)) || ' ',
  'phone-1', 'ip-a') as r_ok \gset
select public.forwarder_redeem_pairing_code(:'code2', 'phone-2', 'ip-a') as r_used \gset
select public.forwarder_redeem_pairing_code('ZZZZ-ZZZZ', 'phone-1', 'ip-a') as r_bad \gset
select public.forwarder_redeem_pairing_code('', 'phone-1', 'ip-a') as r_empty \gset
select public.forwarder_redeem_pairing_code(:'other_admin_code', 'phone-3', 'ip-a') as r_other \gset
select tests.as_owner();

select tests.field_is(:'r_ok', 'ok', 'true', 'redeem: the service role redeems a code typed in lower case with spaces and dashes');
select ok(not ((:'r_ok'::jsonb) ? 'error'), 'redeem: a success carries no error');
select is((select used_by_device from public.forwarder_pairing_codes
            where code_hash = encode(sha256(convert_to(:'code2', 'UTF8')), 'hex') and used_at is not null),
  'phone-1', 'redeem: the code is marked used by that device');
select tests.field_is(:'r_used', 'error', 'used', 'redeem: a code works only once');
select tests.field_is(:'r_used', 'ok', 'false', 'redeem: and the second answer is ok = false');
select is((select used_by_device from public.forwarder_pairing_codes
            where code_hash = encode(sha256(convert_to(:'code2', 'UTF8')), 'hex')),
  'phone-1', 'redeem: the second phone does not take it over');
select tests.field_is(:'r_bad', 'error', 'invalid_code', 'redeem: an unknown code is invalid_code');
select tests.field_is(:'r_empty', 'error', 'invalid_code', 'redeem: an empty code is invalid_code');
select tests.field_is(:'r_other', 'ok', 'true', 'redeem: another admin''s code was not ended by this admin''s new one');
select is((select count(*)::int from public.audit_logs where action = 'forwarder_paired'), 2,
  'redeem: each pairing is written to audit_logs');
select ok(not exists (
    select 1 from public.audit_logs
     where coalesce(reason, '') || coalesce(after_data::text, '') || coalesce(before_data::text, '')
           ~ ('(' || :'code1' || '|' || :'code2' || '|' || :'other_admin_code' || ')')),
  'audit_logs: never contain a code');


-- ------------------------------------------------------------ expiry --------

select tests.as_owner();
insert into public.forwarder_pairing_codes (code_hash, created_by, created_at, expires_at)
values (public.forwarder_pairing_hash('EXPD2345'), tests.id('admin'),
        now() - interval '11 minutes', now() - interval '1 minute');
select tests.as_service_role();
select public.forwarder_redeem_pairing_code('EXPD2345', 'phone-1', 'ip-b') as r_exp \gset
select tests.as_owner();
select tests.field_is(:'r_exp', 'error', 'expired', 'redeem: a code older than 10 minutes is expired');
select is((select used_at from public.forwarder_pairing_codes where code_hash = public.forwarder_pairing_hash('EXPD2345')),
  null::timestamptz, 'redeem: an expired code is not marked used');
select throws_ok(
  $$ insert into public.forwarder_pairing_codes (code_hash, created_at, expires_at)
     values (repeat('a', 64), now(), now() + interval '1 hour') $$,
  '23514', null, 'table: a code cannot live longer than 10 minutes');


-- ------------------------------------------------------------ rate limit ----

-- Nine failures from one address: the tenth attempt still gets through.
select tests.authenticate_as(tests.id('admin'));
select (public.admin_create_forwarder_pairing_code()) ->> 'code' as code3 \gset
select tests.as_service_role();
select is((select count(*)::int from generate_series(1, 9) as g
            where (public.forwarder_redeem_pairing_code('WRONG' || g, 'phone-9', 'ip-nine')) ->> 'error' = 'invalid_code'),
  9, 'rate limit: nine wrong guesses are answered invalid_code');
select public.forwarder_redeem_pairing_code(:'code3', 'phone-9', 'ip-nine') as r_nine \gset
select tests.as_owner();
select tests.field_is(:'r_nine', 'ok', 'true', 'rate limit: after nine failures the right code still works');

-- Ten failures: the address is refused, even with the right code.
select tests.authenticate_as(tests.id('admin'));
select (public.admin_create_forwarder_pairing_code()) ->> 'code' as code4 \gset
select tests.as_service_role();
select is((select count(*)::int from generate_series(1, 10) as g
            where (public.forwarder_redeem_pairing_code('WRONG' || g, 'phone-x', 'ip-flood')) ->> 'error' = 'invalid_code'),
  10, 'rate limit: ten wrong guesses are answered invalid_code');
select public.forwarder_redeem_pairing_code(:'code4', 'phone-x', 'ip-flood') as r_flood \gset
select public.forwarder_redeem_pairing_code(:'code4', 'phone-4', 'ip-other') as r_after \gset
select tests.as_owner();
select tests.field_is(:'r_flood', 'error', 'rate_limited', 'rate limit: the eleventh attempt is refused, right code or not');
select tests.field_is(:'r_after', 'ok', 'true', 'rate limit: the refused code was not used up; another address redeems it');
select is((select used_by_device from public.forwarder_pairing_codes
            where code_hash = public.forwarder_pairing_hash(:'code4')),
  'phone-4', 'rate limit: the code went to the phone that was allowed to try');
select results_eq(
  $$ select count(*)::int, count(*) filter (where ok)::int from public.forwarder_pairing_attempts where ip_hash = 'ip-flood' $$,
  $$ values (11, 0) $$,
  'attempts: every try is recorded, the refused one too');
select results_eq(
  $$ select count(*)::int, count(*) filter (where ok)::int from public.forwarder_pairing_attempts where ip_hash = 'ip-nine' $$,
  $$ values (10, 1) $$,
  'attempts: a success is recorded as ok');

select * from finish();
rollback;
