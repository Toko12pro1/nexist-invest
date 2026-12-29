-- Announcements (0015): who sees which row, the ticker columns, and who may write.
--
-- Inside one test transaction now() never moves, so "scheduled" and "expired"
-- are rows whose publish_at / expires_at sit in the future or the past.
begin;
\ir _helpers.psql
select no_plan();

do $$
begin
  perform tests.create_user('ann',   '+237690015001');   -- no machine
  perform tests.create_user('holly', '+237690015002');   -- holds an active machine
  perform tests.create_user('cara',  '+237690015003');   -- only a completed machine
  perform tests.create_user('admin', '+237690015099', true);

  insert into public.machines (id, name, price_cents, rate_bps, period_days, active)
  values (tests.new_id('m1'), 'TK machine', 100000, 100, 1, true);
  insert into public.user_machines (user_id, machine_id, price_paid_cents, rate_bps, period_days, term_cycles, next_payout_at, status)
  values
    (tests.id('holly'), tests.id('m1'), 100000, 100, 1, 30, now() + interval '1 day', 'active'),
    (tests.id('cara'),  tests.id('m1'), 100000, 100, 1, 30, now() + interval '1 day', 'completed');

  insert into public.announcements (title, body, publish_at, expires_at, audience, kind, priority)
  values
    ('TK live',            'Live for everyone',        now() - interval '1 hour', null,                       'all',             'info',        0),
    ('TK expiring',        'Live, ends tomorrow',      now() - interval '1 hour', now() + interval '1 day',   'all',             'maintenance', 5),
    ('TK scheduled',       'Not published yet',        now() + interval '1 day',  null,                       'all',             'update',      0),
    ('TK expired',         'Ended an hour ago',        now() - interval '2 days', now() - interval '1 hour',  'all',             'festive',     0),
    ('TK holders',         'Machine holders only',     now() - interval '2 hours', null,                      'machine_holders', 'promo',       0),
    ('TK holders expired', 'Holders, already ended',   now() - interval '2 days', now() - interval '1 hour',  'machine_holders', 'info',        0),
    ('TK holders later',   'Holders, not yet',         now() + interval '1 day',  null,                       'machine_holders', 'info',        0);
end $$;

create function tests.titles_visible()
returns text
language sql
as $$
  select coalesce(string_agg(title, ', ' order by title), '')
    from public.announcements
   where title like 'TK %';
$$;
grant execute on function tests.titles_visible() to anon, authenticated, service_role;


-- ---------------------------------------------------------- columns ---------

select has_column('public', 'announcements', 'expires_at', 'columns: expires_at exists');
select has_column('public', 'announcements', 'kind', 'columns: kind exists');
select has_column('public', 'announcements', 'priority', 'columns: priority exists');
select has_column('public', 'announcements', 'show_in_ticker', 'columns: show_in_ticker exists');

insert into public.announcements (title, body) values ('TK defaults', 'Inserted the old way');
select is(
  (select row(kind, priority, show_in_ticker, expires_at)::text from public.announcements where title = 'TK defaults'),
  row('info'::text, 0, true, null::timestamptz)::text,
  'columns: a row inserted without the new columns is info, priority 0, in the ticker, never expires');
delete from public.announcements where title = 'TK defaults';

select throws_ok(
  $$ insert into public.announcements (title, body, kind) values ('TK bad kind', 'x', 'casino') $$,
  '23514', null, 'columns: an unknown kind is refused');
select throws_ok(
  $$ insert into public.announcements (title, body, publish_at, expires_at)
     values ('TK bad expiry', 'x', now(), now() - interval '1 minute') $$,
  '23514', null, 'columns: an expiry before the publish time is refused');


-- ------------------------------------------------------------- anon ---------

select tests.as_anon();
select cmp_ok(tests.visible_count($$ select * from public.announcements where title like 'TK %' $$), '<=', 0::bigint,
  'anon: reads no announcements');
select tests.as_owner();


-- ------------------------------------------------------------ users ---------

select tests.authenticate_as(tests.id('ann'));
select is(tests.titles_visible(), 'TK expiring, TK live',
  'user without a machine: only published, unexpired rows for everyone');
select is(tests.visible_count($$ select * from public.announcements where title = 'TK scheduled' $$), 0::bigint,
  'user: a scheduled announcement is hidden until publish_at');
select is(tests.visible_count($$ select * from public.announcements where title = 'TK expired' $$), 0::bigint,
  'user: an expired announcement is hidden');
select is(tests.visible_count($$ select * from public.announcements where title = 'TK holders' $$), 0::bigint,
  'user without a machine: a machine-holders announcement is hidden');
select tests.as_owner();

select tests.authenticate_as(tests.id('holly'));
select is(tests.titles_visible(), 'TK expiring, TK holders, TK live',
  'machine holder: also sees the live machine-holders row, never the expired or scheduled ones');
select tests.as_owner();

select tests.authenticate_as(tests.id('cara'));
select is(tests.titles_visible(), 'TK expiring, TK live',
  'user whose only machine is completed: not a machine holder');
select tests.as_owner();

-- The ticker's query, as the app sends it.
select tests.authenticate_as(tests.id('holly'));
select is(
  (select string_agg(title, ', ' order by priority desc, publish_at desc)
     from (select title, priority, publish_at
             from public.announcements
            where show_in_ticker and title like 'TK %'
            order by priority desc, publish_at desc
            limit 10) q),
  'TK expiring, TK live, TK holders',
  'ticker: highest priority first, then the newest');
select tests.as_owner();

-- A user who becomes a holder sees the holders row at once; dropping the machine hides it again.
update public.user_machines set status = 'active' where user_id = tests.id('cara');
select tests.authenticate_as(tests.id('cara'));
select is(tests.visible_count($$ select * from public.announcements where title = 'TK holders' $$), 1::bigint,
  'audience: follows the user''s machines (now active)');
select tests.as_owner();
update public.user_machines set status = 'completed' where user_id = tests.id('cara');


-- ------------------------------------------------------------ writes --------

select tests.authenticate_as(tests.id('ann'));
select throws_ok(
  $$ insert into public.announcements (title, body) values ('TK by a user', 'x') $$,
  '42501', null, 'user: cannot create an announcement');
do $do$
begin
  perform tests.try_exec($q$ update public.announcements set expires_at = null, publish_at = now() - interval '3 days' $q$);
  perform tests.try_exec($q$ delete from public.announcements $q$);
end $do$;
select tests.as_owner();
select is((select count(*)::int from public.announcements where title like 'TK %'), 7,
  'user: cannot delete announcements');
select is((select count(*)::int from public.announcements where title = 'TK expired' and expires_at is not null), 1,
  'user: cannot change an announcement');


-- ------------------------------------------------------------- admin --------

select tests.authenticate_as(tests.id('admin'));
select is(tests.visible_count($$ select * from public.announcements where title like 'TK %' $$), 7::bigint,
  'admin: sees every announcement, scheduled and expired included');
select lives_ok(
  $$ insert into public.announcements (title, body, kind, priority, show_in_ticker, expires_at, created_by)
     values ('TK by admin', 'x', 'festive', 10, false, now() + interval '7 days', tests.id('admin')) $$,
  'admin: creates an announcement with the ticker fields');
select is(
  (select row(kind, priority, show_in_ticker)::text from public.announcements where title = 'TK by admin'),
  row('festive'::text, 10, false)::text,
  'admin: the ticker fields are stored');
select lives_ok(
  $$ update public.announcements set expires_at = now() + interval '1 hour' where title = 'TK by admin' $$,
  'admin: updates an announcement');
select tests.as_owner();

select tests.authenticate_as(tests.id('ann'));
select is(tests.visible_count($$ select * from public.announcements where title = 'TK by admin' $$), 1::bigint,
  'user: sees the admin''s new live announcement (show_in_ticker only filters the strip)');
select tests.as_owner();

select * from finish();
rollback;
