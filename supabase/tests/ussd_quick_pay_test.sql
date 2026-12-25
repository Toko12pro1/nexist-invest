-- Tap-to-pay USSD templates and the retired user deposit requests (0006).
begin;
\ir _helpers.psql
select no_plan();

do $$
begin
  perform tests.create_user('alice', '+237690007001');
  perform tests.create_user('admin', '+237690007099', true);
end $$;

create function tests.set_template(p_code text, p_template text)
returns void
language plpgsql
as $$
begin
  update public.payment_methods set ussd_template = p_template where code = p_code;
end;
$$;


-- ------------------------------------------------------- the template -------

select has_column('public', 'payment_methods', 'ussd_template', '0006: payment_methods.ussd_template exists');
select is((select count(*)::int from public.payment_methods where ussd_template is not null), 0,
  '0006: nothing is seeded (the owner enters and tests the real code)');

select lives_ok($$ select tests.set_template('mtn_momo', '*126*1*1*{number}*{amount}#') $$,
  'ussd_template accepts *126*1*1*{number}*{amount}#');
select is((select ussd_template from public.payment_methods where code = 'mtn_momo'), '*126*1*1*{number}*{amount}#',
  'ussd_template is stored as typed');
select lives_ok($$ select tests.set_template('orange_money', '#150*1*1*{number}*{amount}#') $$,
  'ussd_template accepts # and the placeholders in any position');
select lives_ok($$ select tests.set_template('orange_money', '*150#') $$,
  'ussd_template accepts a code without placeholders');
select lives_ok($$ select tests.set_template('orange_money', repeat('1', 80)) $$,
  'ussd_template accepts exactly 80 characters');
select lives_ok($$ select tests.set_template('orange_money', null) $$,
  'ussd_template accepts null (no quick-pay code)');

select throws_ok($$ select tests.set_template('mtn_momo', '*126*1*1*{number}*{amount}#;') $$,
  '23514', null, 'ussd_template rejects ";"');
select throws_ok($$ select tests.set_template('mtn_momo', '*126*1*1*{number}*{amount}# ') $$,
  '23514', null, 'ussd_template rejects spaces');
select throws_ok($$ select tests.set_template('mtn_momo', 'tel:*126#') $$,
  '23514', null, 'ussd_template rejects letters (a "tel:" prefix)');
select throws_ok($$ select tests.set_template('mtn_momo', '*126*{name}#') $$,
  '23514', null, 'ussd_template rejects unknown placeholders');
select throws_ok($$ select tests.set_template('mtn_momo', '*126*{number#') $$,
  '23514', null, 'ussd_template rejects a broken placeholder');
select throws_ok($$ select tests.set_template('mtn_momo', '*126*+237690000000#') $$,
  '23514', null, 'ussd_template rejects "+"');
select throws_ok($$ select tests.set_template('mtn_momo', E'*126#\n*127#') $$,
  '23514', null, 'ussd_template rejects a line break');
select throws_ok($$ select tests.set_template('mtn_momo', '') $$,
  '23514', null, 'ussd_template rejects an empty string (use null)');
select throws_ok($$ select tests.set_template('mtn_momo', repeat('1', 81)) $$,
  '23514', null, 'ussd_template rejects more than 80 characters');
select is((select ussd_template from public.payment_methods where code = 'mtn_momo'), '*126*1*1*{number}*{amount}#',
  'ussd_template: the rejected values left the stored code alone');


-- --------------------------------------------------------- who edits it -----

select tests.authenticate_as(tests.id('alice'));
select is(tests.visible_count('select ussd_template from public.payment_methods'), 3::bigint,
  'users can read every payment method, template included');
do $do$ begin perform tests.try_exec($q$ update public.payment_methods set ussd_template = '*999#' where code = 'mtn_momo' $q$); end $do$;
select tests.as_owner();
select is((select ussd_template from public.payment_methods where code = 'mtn_momo'), '*126*1*1*{number}*{amount}#',
  'a user cannot change the template');

select tests.authenticate_as(tests.id('admin'));
select lives_ok($$ update public.payment_methods set ussd_template = '*126*9*{number}*{amount}#' where code = 'mtn_momo' $$,
  'an admin can change the template');
select tests.as_owner();
select is((select ussd_template from public.payment_methods where code = 'mtn_momo'), '*126*9*{number}*{amount}#',
  'the admin''s change is saved');


-- ------------------------------------------- user deposit requests retired --

select tests.authenticate_as(tests.id('alice'));
select throws_ok(
  $$ insert into public.deposits (user_id, amount_cents, method, reference)
     values (tests.id('alice'), 5000000, 'mtn_momo', 'FAKE-REQUEST-1') $$,
  '42501', null,
  '0006: users can no longer create deposit requests (that an admin could approve twice)');
select tests.as_owner();
select is((select count(*)::int from public.deposits), 0, '0006: no deposit row was created');
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename = 'deposits' and cmd = 'INSERT'), 0,
  '0006: the deposits insert policy is gone');
select is((select instructions from public.payment_methods where code = 'mtn_momo'), '',
  '0006: the old "put your reference code in the note" instructions were cleared');

select * from finish();
rollback;
