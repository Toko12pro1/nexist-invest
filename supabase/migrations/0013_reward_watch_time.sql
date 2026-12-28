-- Server-side watch time for video rewards, and daily caps for videos and tasks.
--
-- Before this migration only the browser timer decided when a video reward
-- could be claimed: anyone could call claim_video_reward straight away, and
-- videos.daily_cap was never checked. Now:
--
--   * start_video_view records, on the server, when the user started a video.
--     One watch at a time per user: starting another video replaces the
--     previous start. Starting the same video again keeps the original time,
--     so reloading the page does not reset the countdown.
--   * claim_video_reward pays only when that start row exists for this video
--     and at least duration_sec has passed since it (2 seconds of tolerance for
--     network delay). The start row is used up by the claim.
--   * Daily caps ("Maximum rewarded views per user per day" in Admin > Videos):
--     a reward is refused when the user already received daily_cap rewards of
--     that kind in the rolling last 24 hours, counted from ledger_entries, the
--     same window and source as the casino daily loss limit (0005).
--     Videos use videos.daily_cap (0001); tasks had no cap, so tasks.daily_cap
--     is added with the same default of 5.
--
-- Signatures and return types of claim_video_reward and complete_task are
-- unchanged. A client that never calls start_video_view (the frontend deployed
-- before this migration) is refused with "Start the video before claiming the
-- reward." until the new frontend is live.


-- ============================================================
-- WATCH SESSIONS: one row per user, the video being watched now
-- ============================================================
create table if not exists public.video_watch_sessions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  started_at timestamptz not null default now()
);

alter table public.video_watch_sessions enable row level security;

-- Users read their own row (the videos page uses it); admins read all.
-- No insert/update/delete policy: rows are written only by the RPCs below.
create policy video_watch_sessions_select on public.video_watch_sessions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Belt and braces on top of RLS: the API roles cannot write this table at all.
revoke all on public.video_watch_sessions from anon;
revoke insert, update, delete, truncate on public.video_watch_sessions from authenticated;
grant select on public.video_watch_sessions to authenticated;
grant select, insert, update, delete on public.video_watch_sessions to service_role;


-- ============================================================
-- TASK DAILY CAP (videos.daily_cap already exists since 0001)
-- ============================================================
alter table public.tasks
  add column if not exists daily_cap integer not null default 5 check (daily_cap > 0);


-- ============================================================
-- REWARDS RECEIVED IN THE LAST 24 HOURS (internal)
-- ============================================================
create or replace function public.reward_count_24h(p_user_id uuid, p_entry_type text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
    from public.ledger_entries
   where user_id = p_user_id
     and entry_type = p_entry_type
     and created_at > now() - interval '24 hours';
$$;


-- ============================================================
-- START VIDEO VIEW
-- Returns { video_id, started_at, required_seconds, remaining_seconds }.
-- ============================================================
create or replace function public.start_video_view(
  p_user_id uuid,
  p_video_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_video record;
  v_started_at timestamptz;
  v_remaining integer;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select * into v_video from videos where id = p_video_id and active;
  if not found then raise exception 'Video not available.'; end if;

  -- Refuse up front what the claim would refuse anyway, so nobody watches for nothing.
  if exists (select 1 from video_views where user_id = p_user_id and video_id = p_video_id and rewarded) then
    raise exception 'Already claimed.';
  end if;
  if public.reward_count_24h(p_user_id, 'video_reward') >= v_video.daily_cap then
    raise exception 'Daily video reward limit reached: % per 24 hours.', v_video.daily_cap;
  end if;

  insert into video_watch_sessions as s (user_id, video_id, started_at)
  values (p_user_id, p_video_id, now())
  on conflict (user_id) do update
    set video_id = excluded.video_id,
        started_at = case when s.video_id = excluded.video_id then s.started_at else excluded.started_at end
  returning s.started_at into v_started_at;

  v_remaining := greatest(0, ceil(v_video.duration_sec - extract(epoch from (now() - v_started_at))))::integer;

  return jsonb_build_object(
    'video_id', p_video_id,
    'started_at', v_started_at,
    'required_seconds', v_video.duration_sec,
    'remaining_seconds', v_remaining
  );
end;
$$;


-- ============================================================
-- CLAIM VIDEO REWARD (same signature as 0002; adds watch time and daily cap)
-- ============================================================
create or replace function public.claim_video_reward(
  p_user_id uuid,
  p_video_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_video record;
  v_balance bigint;
  v_new_balance bigint;
  v_started_at timestamptz;
  v_elapsed numeric;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select * into v_video from videos where id = p_video_id and active;
  if not found then raise exception 'Video not available.'; end if;

  -- Lock the wallet first: a second claim sent at the same moment waits here,
  -- then sees rewarded = true (or the cap reached) below and is refused instead
  -- of paying twice.
  select balance_cents into v_balance from wallets where user_id = p_user_id for update;

  if exists (select 1 from video_views where user_id = p_user_id and video_id = p_video_id and rewarded) then
    raise exception 'Already claimed.';
  end if;

  -- Watch time, measured by the server from start_video_view.
  select started_at into v_started_at
    from video_watch_sessions
   where user_id = p_user_id and video_id = p_video_id;
  if not found then
    raise exception 'Start the video before claiming the reward.';
  end if;
  v_elapsed := extract(epoch from (now() - v_started_at));
  if v_elapsed + 2 < v_video.duration_sec then
    raise exception 'Keep watching: % seconds left.', greatest(1, ceil(v_video.duration_sec - v_elapsed))::integer;
  end if;

  -- Daily cap, counted under the wallet lock so parallel claims cannot overshoot it.
  if public.reward_count_24h(p_user_id, 'video_reward') >= v_video.daily_cap then
    raise exception 'Daily video reward limit reached: % per 24 hours.', v_video.daily_cap;
  end if;

  insert into video_views (user_id, video_id, started_at, completed_at, rewarded)
  values (p_user_id, p_video_id, v_started_at, now(), true)
  on conflict (user_id, video_id) do update set completed_at = now(), rewarded = true;

  delete from video_watch_sessions where user_id = p_user_id;

  v_new_balance := v_balance + v_video.reward_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, v_video.reward_cents, v_new_balance, 'video_reward', 'videos', p_video_id::text);
end;
$$;


-- ============================================================
-- COMPLETE TASK (same signature as 0002; adds the daily cap)
-- ============================================================
create or replace function public.complete_task(
  p_user_id uuid,
  p_task_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_task record;
  v_balance bigint;
  v_new_balance bigint;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  select * into v_task from tasks where id = p_task_id and active;
  if not found then raise exception 'Task not available.'; end if;

  -- Same ordering as claim_video_reward: lock first, then check.
  select balance_cents into v_balance from wallets where user_id = p_user_id for update;

  if exists (select 1 from task_completions where user_id = p_user_id and task_id = p_task_id) then
    raise exception 'Already completed.';
  end if;

  if public.reward_count_24h(p_user_id, 'task_reward') >= v_task.daily_cap then
    raise exception 'Daily task reward limit reached: % per 24 hours.', v_task.daily_cap;
  end if;

  insert into task_completions (user_id, task_id) values (p_user_id, p_task_id);

  v_new_balance := v_balance + v_task.reward_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, v_task.reward_cents, v_new_balance, 'task_reward', 'tasks', p_task_id::text);
end;
$$;


-- ============================================================
-- Permissions
-- ============================================================
revoke execute on function public.reward_count_24h(uuid, text) from public, anon, authenticated;

revoke execute on function public.start_video_view(uuid, uuid) from public, anon;
revoke execute on function public.claim_video_reward(uuid, uuid) from public, anon;
revoke execute on function public.complete_task(uuid, uuid) from public, anon;

grant execute on function public.start_video_view(uuid, uuid) to authenticated;
grant execute on function public.claim_video_reward(uuid, uuid) to authenticated;
grant execute on function public.complete_task(uuid, uuid) to authenticated;
