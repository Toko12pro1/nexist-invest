-- Flyers (0016), as pgTAP.
--
-- Rules under test:
--   * a user sees live flyers only: active, already started and not yet ended;
--   * a visitor who is not signed in sees nothing;
--   * an admin sees every flyer and creates, edits, reorders and deletes them;
--   * a user can neither create, change nor delete a flyer;
--   * the checks: internal links only, title / subtitle / button lengths, preset keys,
--     languages, image paths (site photo or bucket object), button label and link
--     together, a window that ends after it starts, accent colour shape;
--   * created_by and created_at never change; updated_at follows every edit;
--   * the "flyers" Storage bucket and its policies, when this database has Storage
--     (the CI database runs Postgres only, so those checks may be skipped).
begin;
\ir _helpers.psql
select no_plan();

do $$
begin
  perform tests.create_user('user', '+237690160001');
  perform tests.create_user('admin', '+237690160099', true);
end $$;

insert into public.flyers (id, title, starts_at, ends_at, active, sort_order) values
  (tests.new_id('live'), 'Live now', now() - interval '1 day', null, true, 1),
  (tests.new_id('live_ending'), 'Ends tomorrow', now() - interval '1 day', now() + interval '1 day', true, 2),
  (tests.new_id('scheduled'), 'Starts tomorrow', now() + interval '1 day', null, true, 3),
  (tests.new_id('ended'), 'Ended yesterday', now() - interval '3 days', now() - interval '1 day', true, 4),
  (tests.new_id('inactive'), 'Switched off', now() - interval '1 day', null, false, 5);


-- ====== 1. who sees which flyers ===========================================

select tests.authenticate_as(tests.id('user'));
select is(
  (select string_agg(title, ' | ' order by sort_order) from public.flyers),
  'Live now | Ends tomorrow',
  'rls: a user sees the live flyers only (not scheduled, ended or switched off)');

select tests.as_anon();
select is(tests.visible_count('select * from public.flyers'), -1::bigint,
  'rls: a visitor who is not signed in may not read flyers at all');

select tests.authenticate_as(tests.id('admin'));
select is(tests.visible_count('select * from public.flyers'), 5::bigint, 'rls: an admin sees every flyer');


-- ====== 2. only an admin writes ============================================

select tests.authenticate_as(tests.id('user'));
select is(tests.try_exec($q$ insert into public.flyers (title) values ('Mine') $q$), '42501',
  'rls: a user cannot create a flyer');
select is(tests.try_exec(format($q$ update public.flyers set title = 'Hacked' where id = %L $q$, tests.id('live'))), 'ok',
  'rls: a user''s update runs but matches no row');
select is(tests.try_exec(format($q$ delete from public.flyers where id = %L $q$, tests.id('live'))), 'ok',
  'rls: a user''s delete runs but matches no row');
select tests.as_owner();
select is((select title from public.flyers where id = tests.id('live')), 'Live now',
  'rls: the live flyer is unchanged and still there after the user tried');

select tests.authenticate_as(tests.id('admin'));
select is(tests.try_exec($q$
  insert into public.flyers (title, subtitle, cta_label, cta_href, design, locale, sort_order)
  values ('Admin flyer', 'One line', 'Open', '/machines', 'gold', 'fr', 6)
$q$), 'ok', 'admin: creates a flyer');
select is(
  (select created_by from public.flyers where title = 'Admin flyer'), tests.id('admin'),
  'admin: created_by is filled in with the admin');
select is(tests.try_exec(format($q$ update public.flyers set sort_order = 0, active = false where id = %L $q$, tests.id('live'))), 'ok',
  'admin: reorders and switches off a flyer');
select is(tests.try_exec(format($q$ delete from public.flyers where id = %L $q$, tests.id('ended'))), 'ok',
  'admin: deletes a flyer');
select tests.as_owner();
select is((select sort_order from public.flyers where id = tests.id('live') and not active), 0,
  'admin: the reorder and switch-off were saved');
select is((select count(*)::int from public.flyers where id = tests.id('ended')), 0, 'admin: the deleted flyer is gone');

select tests.authenticate_as(tests.id('user'));
select is(
  (select string_agg(title, ' | ' order by sort_order) from public.flyers),
  'Ends tomorrow | Admin flyer',
  'rls: once switched off a flyer leaves the user''s carousel; the new one joins it');


-- ====== 3. bookkeeping columns =============================================

select tests.authenticate_as(tests.id('admin'));
do $do$ begin
  perform tests.try_exec(format(
    $q$ update public.flyers set created_by = %L, created_at = '2000-01-01', updated_at = '2000-01-01' where title = 'Admin flyer' $q$,
    tests.id('user')));
end $do$;
select tests.as_owner();
select is((select created_by from public.flyers where title = 'Admin flyer'), tests.id('admin'),
  'touch: created_by cannot be rewritten');
select isnt((select created_at from public.flyers where title = 'Admin flyer'), '2000-01-01'::timestamptz,
  'touch: created_at cannot be rewritten');
select is((select updated_at from public.flyers where title = 'Admin flyer'), now(),
  'touch: updated_at is the time of the edit, not a value sent by the client');


-- ====== 4. what a flyer may contain ========================================

select lives_ok($$ insert into public.flyers (title, cta_label, cta_href) values ('Root link', 'Home', '/') $$,
  'check: "/" is a valid link');
select lives_ok($$ insert into public.flyers (title, cta_label, cta_href) values ('Query link', 'Solar', '/machines?category=solar#top') $$,
  'check: an internal path with a query and a hash is valid');
select throws_ok($$ insert into public.flyers (title, cta_label, cta_href) values ('x', 'Go', 'https://evil.example') $$,
  '23514', null, 'check: an external https link is refused');
select throws_ok($$ insert into public.flyers (title, cta_label, cta_href) values ('x', 'Go', '//evil.example') $$,
  '23514', null, 'check: a protocol-relative link (//host) is refused');
select throws_ok($$ insert into public.flyers (title, cta_label, cta_href) values ('x', 'Go', '/\evil.example') $$,
  '23514', null, 'check: a backslash link (/\host, read as //host by browsers) is refused');
select throws_ok($$ insert into public.flyers (title, cta_label, cta_href) values ('x', 'Go', 'javascript:alert(1)') $$,
  '23514', null, 'check: a javascript: link is refused');
select throws_ok($$ insert into public.flyers (title, cta_label, cta_href) values ('x', 'Go', 'machines') $$,
  '23514', null, 'check: a link must start with /');
select throws_ok($$ insert into public.flyers (title, cta_label, cta_href) values ('x', 'Go', '/a b') $$,
  '23514', null, 'check: a link with a space is refused');
select throws_ok($$ insert into public.flyers (title, cta_label) values ('x', 'Go') $$,
  '23514', null, 'check: a button label needs a link');
select throws_ok($$ insert into public.flyers (title, cta_href) values ('x', '/deposit') $$,
  '23514', null, 'check: a link needs a button label');
select throws_ok($$ insert into public.flyers (title, cta_label, cta_href) values ('x', repeat('b', 25), '/deposit') $$,
  '23514', null, 'check: a button label is at most 24 characters');

select lives_ok($$ insert into public.flyers (title) values (repeat('t', 40)) $$, 'check: a 40-character title is fine');
select throws_ok($$ insert into public.flyers (title) values (repeat('t', 41)) $$,
  '23514', null, 'check: a title is at most 40 characters');
select throws_ok($$ insert into public.flyers (title) values ('   ') $$,
  '23514', null, 'check: a blank title is refused');
select throws_ok($$ insert into public.flyers (title, subtitle) values ('x', repeat('s', 81)) $$,
  '23514', null, 'check: a subtitle is at most 80 characters');
select throws_ok($$ insert into public.flyers (title, design) values ('x', 'rainbow') $$,
  '23514', null, 'check: the design is one of the presets');
select throws_ok($$ insert into public.flyers (title, locale) values ('x', 'pt') $$,
  '23514', null, 'check: the language is fr, en, es, de or it');
select throws_ok($$ insert into public.flyers (title, accent) values ('x', 'red') $$,
  '23514', null, 'check: the accent is a #rrggbb colour');
select lives_ok($$ insert into public.flyers (title, accent) values ('Accent', '#10b981') $$, 'check: #10b981 is a valid accent');
select throws_ok($$ insert into public.flyers (title, starts_at, ends_at) values ('x', now(), now() - interval '1 hour') $$,
  '23514', null, 'check: a flyer cannot end before it starts');

select lives_ok($$ insert into public.flyers (title, image_path) values ('Site photo', 'site:/images/hero-solar.jpg') $$,
  'check: a site photo path is valid');
select lives_ok($$ insert into public.flyers (title, image_path) values ('Upload', '2026/1735400000-ab12cd.webp') $$,
  'check: a bucket object path is valid');
select throws_ok($$ insert into public.flyers (title, image_path) values ('x', 'site:/images/../secret.jpg') $$,
  '23514', null, 'check: a site photo path cannot climb out of /images');
select throws_ok($$ insert into public.flyers (title, image_path) values ('x', '2026/../abc.png') $$,
  '23514', null, 'check: a bucket path cannot contain ..');
select throws_ok($$ insert into public.flyers (title, image_path) values ('x', 'https://evil.example/a.jpg') $$,
  '23514', null, 'check: an image from another site is refused');
select throws_ok($$ insert into public.flyers (title, image_path) values ('x', 'banner.gif') $$,
  '23514', null, 'check: images are jpg, png or webp');


-- ====== 5. the Storage bucket (only where this database has Storage) =========

create function tests.flyer_storage_ready()
returns boolean
language sql
stable
as $$
  select to_regclass('storage.objects') is not null
     and exists (select 1 from pg_policies
                  where schemaname = 'storage' and tablename = 'objects' and policyname = 'flyers_admin_insert')
     and coalesce((select relrowsecurity from pg_class where oid = to_regclass('storage.objects')), false)
     and coalesce(has_table_privilege('authenticated', to_regclass('storage.objects'), 'insert'), false);
$$;
grant execute on function tests.flyer_storage_ready() to anon, authenticated, service_role;

select case when to_regclass('storage.buckets') is null
  then skip('no storage schema in this database', 1)
  else is(tests.visible_count($q$ select 1 from storage.buckets where id = 'flyers' $q$), 1::bigint,
          'storage: the flyers bucket exists')
end;

select case when not tests.flyer_storage_ready()
  then skip('the flyers storage policies are not installed in this database', 4)
  else collect_tap(
    is((select count(*)::int from pg_policies
         where schemaname = 'storage' and tablename = 'objects' and policyname like 'flyers\_%'), 4,
       'storage: four flyers policies (read, insert, update, delete)'),
    is((select count(*)::int from pg_policies
         where schemaname = 'storage' and tablename = 'objects' and policyname like 'flyers\_admin\_%'
           and coalesce(qual, '') || coalesce(with_check, '') like '%is_admin()%'), 3,
       'storage: every write policy requires an admin'),
    is((select cmd from pg_policies where schemaname = 'storage' and policyname = 'flyers_public_read'), 'SELECT',
       'storage: the read policy is select only'),
    ok((select roles @> array['anon'::name, 'authenticated'::name] from pg_policies
         where schemaname = 'storage' and policyname = 'flyers_public_read'),
       'storage: visitors and users may read flyer images')
  )
end;

select tests.authenticate_as(tests.id('user'));
select case when not tests.flyer_storage_ready()
  then skip('the flyers storage policies are not installed in this database', 1)
  else is(tests.try_exec($q$ insert into storage.objects (bucket_id, name) values ('flyers', 'tests/by-user.png') $q$), '42501',
          'storage: a user cannot upload a flyer image')
end;

select tests.authenticate_as(tests.id('admin'));
select case when not tests.flyer_storage_ready()
  then skip('the flyers storage policies are not installed in this database', 2)
  else collect_tap(
    is(tests.try_exec($q$ insert into storage.objects (bucket_id, name) values ('flyers', 'tests/by-admin.png') $q$), 'ok',
       'storage: an admin uploads a flyer image'),
    is(tests.try_exec($q$ insert into storage.objects (bucket_id, name) values ('flyers', 'tests/by-admin.svg') $q$), '42501',
       'storage: even an admin cannot store a non-image name (svg)')
  )
end;

select tests.authenticate_as(tests.id('user'));
select case when not tests.flyer_storage_ready()
  then skip('the flyers storage policies are not installed in this database', 1)
  else is(tests.try_exec($q$ delete from storage.objects where bucket_id = 'flyers' $q$), 'ok',
          'storage: a user''s delete runs but matches nothing')
end;
select tests.as_owner();
select case when not tests.flyer_storage_ready()
  then skip('the flyers storage policies are not installed in this database', 1)
  else is(tests.visible_count($q$ select 1 from storage.objects where bucket_id = 'flyers' and name = 'tests/by-admin.png' $q$), 1::bigint,
          'storage: the admin''s image is still there after the user tried to delete it')
end;

select * from finish();
rollback;
