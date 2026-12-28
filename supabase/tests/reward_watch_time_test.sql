-- Video rewards need server-measured watch time (0013); videos and tasks respect
-- their daily cap over the rolling last 24 hours.
--
-- Inside one test transaction now() never moves, so "time passing" is simulated
-- by moving video_watch_sessions.started_at (or ledger created_at) back as the owner.
begin;
\ir _helpers.psql
select no_plan();

do $$
begin
  perform tests.create_user('vera', '+237690010001');   -- watch time and video cap
  perform tests.create_user('walt', '+237690010002');   -- another user; task cap

  insert into public.videos (id, title, url, duration_sec, reward_cents, daily_cap, active)
  values
    (tests.new_id('v1'),  'Watch test 1', 'https://example.com/v1', 30, 5000, 2, true),
    (tests.new_id('v2'),  'Watch test 2', 'https://example.com/v2', 30, 5000, 2, true),
    (tests.new_id('v3'),  'Watch test 3', 'https://example.com/v3', 30, 5000, 2, true),
    (tests.new_id('v4'),  'Watch test 4', 'https://example.com/v4', 30, 5000, 2, true),
    (tests.new_id('off'), 'Switched off', 'https://example.com/off', 30, 5000, 2, false);
  insert into public.tasks (id, title, reward_cents, daily_cap)
  values
    (tests.new_id('t1'), 'Task test 1', 1000, 1),
    (tests.new_id('t2'), 'Task test 2', 1000, 1);
end $$;

-- Pretend the user started her current video p_age ago.
create function tests.watched_for(p_user uuid, p_age interval)
returns void
language sql
as $$
  update public.video_watch_sessions set started_at = now() - p_age where user_id = p_user;
$$;


-- ------------------------------------------------------- privileges ---------

select ok(not has_function_privilege('anon', 'public.start_video_view(uuid, uuid)', 'execute'),
  'privileges: anonymous visitors cannot start a video view');
select ok(has_function_privilege('authenticated', 'public.start_video_view(uuid, uuid)', 'execute'),
  'privileges: signed-in users can start a video view');
select ok(not has_function_privilege('authenticated', 'public.reward_count_24h(uuid, text)', 'execute'),
  'privileges: reward_count_24h is internal');


-- --------------------------------------------------- start_video_view -------

select tests.authenticate_as(tests.id('vera'));
select throws_ok($$ select public.start_video_view(tests.id('walt'), tests.id('v1')) $$,
  'P0001', 'Not authorized.', 'start: nobody starts a video for someone else');
select throws_ok($$ select public.start_video_view(tests.id('vera'), tests.id('off')) $$,
  'P0001', 'Video not available.', 'start: an inactive video cannot be started');

select tests.try_jsonb($$ select public.start_video_view(tests.id('vera'), tests.id('v1')) $$) as r \gset
select tests.field_is(:'r', 'required_seconds', '30', 'start: returns the required watch time');
select tests.field_is(:'r', 'remaining_seconds', '30', 'start: the full 30 seconds remain at the start');
select tests.field_is(:'r', 'video_id', tests.id('v1')::text, 'start: returns the video started');
select ok((:'r'::jsonb ->> 'started_at') is not null, 'start: returns started_at');


-- --------------------------------------------------- claim: watch time -------

select tests.as_owner();
delete from public.video_watch_sessions where user_id = tests.id('vera');
select tests.authenticate_as(tests.id('vera'));
select throws_ok($$ select public.claim_video_reward(tests.id('vera'), tests.id('v1')) $$,
  'P0001', 'Start the video before claiming the reward.', 'claim: refused without a server-side start');

select lives_ok($$ select public.start_video_view(tests.id('vera'), tests.id('v1')) $$, 'claim: vera starts video 1');
select throws_ok($$ select public.claim_video_reward(tests.id('vera'), tests.id('v1')) $$,
  'P0001', 'Keep watching: 30 seconds left.', 'claim: refused straight after the start');

select tests.as_owner();
select tests.watched_for(tests.id('vera'), interval '27 seconds');
select tests.authenticate_as(tests.id('vera'));
select throws_ok($$ select public.claim_video_reward(tests.id('vera'), tests.id('v1')) $$,
  'P0001', 'Keep watching: 3 seconds left.', 'claim: refused 3 seconds early (beyond the 2-second tolerance)');

select tests.as_owner();
select is(tests.balance(tests.id('vera')), 0::bigint, 'claim: nothing was paid by the refused claims');
select tests.watched_for(tests.id('vera'), interval '28 seconds');
select tests.authenticate_as(tests.id('vera'));
select lives_ok($$ select public.claim_video_reward(tests.id('vera'), tests.id('v1')) $$,
  'claim: accepted after the duration, within the 2-second tolerance');

select tests.as_owner();
select is(tests.balance(tests.id('vera')), 5000::bigint, 'claim: vera is paid 50 FCFA');
select is((select count(*)::int from public.ledger_entries where user_id = tests.id('vera') and entry_type = 'video_reward'), 1,
  'claim: one video_reward ledger entry');
select is((select rewarded from public.video_views where user_id = tests.id('vera') and video_id = tests.id('v1')), true,
  'claim: the view is marked rewarded');
select is((select count(*)::int from public.video_watch_sessions where user_id = tests.id('vera')), 0,
  'claim: the start is used up by the claim');

select tests.authenticate_as(tests.id('vera'));
select throws_ok($$ select public.claim_video_reward(tests.id('vera'), tests.id('v1')) $$,
  'P0001', 'Already claimed.', 'claim: the reward is paid once');
select throws_ok($$ select public.start_video_view(tests.id('vera'), tests.id('v1')) $$,
  'P0001', 'Already claimed.', 'start: a claimed video cannot be started again');


-- ------------------------------------------------ one video at a time -------

select lives_ok($$ select public.start_video_view(tests.id('vera'), tests.id('v2')) $$, 'session: vera starts video 2');
select tests.as_owner();
select tests.watched_for(tests.id('vera'), interval '10 seconds');
select tests.authenticate_as(tests.id('vera'));
select tests.try_jsonb($$ select public.start_video_view(tests.id('vera'), tests.id('v2')) $$) as r \gset
select tests.field_is(:'r', 'remaining_seconds', '20',
  'session: starting the same video again keeps the original start (20 of 30 seconds left)');

select lives_ok($$ select public.start_video_view(tests.id('vera'), tests.id('v3')) $$, 'session: vera switches to video 3');
select tests.as_owner();
select tests.watched_for(tests.id('vera'), interval '1 minute');
select tests.authenticate_as(tests.id('vera'));
select throws_ok($$ select public.claim_video_reward(tests.id('vera'), tests.id('v2')) $$,
  'P0001', 'Start the video before claiming the reward.', 'session: switching videos cancels the previous start');
select lives_ok($$ select public.claim_video_reward(tests.id('vera'), tests.id('v3')) $$,
  'session: the video being watched can be claimed');


-- ---------------------------------------------------- video daily cap -------

-- vera now has 2 video rewards in the last 24 hours; every test video has daily_cap 2.
select throws_ok($$ select public.start_video_view(tests.id('vera'), tests.id('v4')) $$,
  'P0001', 'Daily video reward limit reached: 2 per 24 hours.', 'cap: starting a video is refused once the cap is reached');

-- Even with a fully watched start, the claim itself enforces the cap.
select tests.as_owner();
insert into public.video_watch_sessions (user_id, video_id, started_at)
values (tests.id('vera'), tests.id('v4'), now() - interval '1 minute');
select tests.authenticate_as(tests.id('vera'));
select throws_ok($$ select public.claim_video_reward(tests.id('vera'), tests.id('v4')) $$,
  'P0001', 'Daily video reward limit reached: 2 per 24 hours.', 'cap: the claim is refused once the cap is reached');

select tests.as_owner();
select is(tests.balance(tests.id('vera')), 10000::bigint, 'cap: vera holds exactly two rewards');
update public.ledger_entries set created_at = now() - interval '25 hours'
 where user_id = tests.id('vera') and entry_type = 'video_reward';
select tests.authenticate_as(tests.id('vera'));
select lives_ok($$ select public.claim_video_reward(tests.id('vera'), tests.id('v4')) $$,
  'cap: rewards older than 24 hours no longer count');
select tests.as_owner();
select is(tests.balance(tests.id('vera')), 15000::bigint, 'cap: vera holds three rewards');


-- ------------------------------------------------------ the session table ---

select tests.authenticate_as(tests.id('walt'));
select lives_ok($$ select public.start_video_view(tests.id('walt'), tests.id('v1')) $$, 'rls: walt starts video 1');
select tests.authenticate_as(tests.id('vera'));
select lives_ok($$ select public.start_video_view(tests.id('vera'), tests.id('v2')) $$, 'rls: vera starts video 2');
select is(tests.visible_count('select * from public.video_watch_sessions'), 1::bigint,
  'rls: a user sees only her own watch session');
select is(tests.visible_count(format('select * from public.video_watch_sessions where user_id = %L', tests.id('walt'))), 0::bigint,
  'rls: a user cannot read another user''s watch session');
select throws_ok(
  $$ insert into public.video_watch_sessions (user_id, video_id, started_at)
     values (tests.id('walt'), tests.id('v3'), now() - interval '1 hour') $$,
  '42501', null, 'rls: a user cannot write a watch session');
-- Attempts to fake watch time by hand. Their effect is checked below as the owner.
do $do$
begin
  perform tests.try_exec($q$ update public.video_watch_sessions set started_at = now() - interval '1 hour' $q$);
  perform tests.try_exec($q$ delete from public.video_watch_sessions $q$);
end $do$;
select tests.as_owner();
select is((select started_at from public.video_watch_sessions where user_id = tests.id('vera')), now(),
  'rls: her UPDATE did not move her start back');
select is((select count(*)::int from public.video_watch_sessions), 2, 'rls: her DELETE removed nothing');
select tests.as_anon();
select cmp_ok(tests.visible_count('select * from public.video_watch_sessions'), '<=', 0::bigint,
  'rls: anon reads no watch sessions');
select tests.as_owner();


-- ----------------------------------------------------- task daily cap -------

select tests.authenticate_as(tests.id('walt'));
select lives_ok($$ select public.complete_task(tests.id('walt'), tests.id('t1')) $$, 'task cap: walt completes task 1');
select throws_ok($$ select public.complete_task(tests.id('walt'), tests.id('t1')) $$,
  'P0001', 'Already completed.', 'task cap: a task is still paid once');
select throws_ok($$ select public.complete_task(tests.id('walt'), tests.id('t2')) $$,
  'P0001', 'Daily task reward limit reached: 1 per 24 hours.', 'task cap: a second task the same day is refused (cap 1)');
select tests.as_owner();
update public.ledger_entries set created_at = now() - interval '25 hours'
 where user_id = tests.id('walt') and entry_type = 'task_reward';
select tests.authenticate_as(tests.id('walt'));
select lives_ok($$ select public.complete_task(tests.id('walt'), tests.id('t2')) $$,
  'task cap: tasks older than 24 hours no longer count');
select tests.as_owner();
select is(tests.balance(tests.id('walt')), 2000::bigint, 'task cap: walt holds two task rewards');


-- ------------------------------------------------------------ the books -----

select is_empty(
  $$ select * from tests.ledger_mismatches() $$,
  'books: every wallet equals its ledger after the reward claims');

select * from finish();
rollback;
