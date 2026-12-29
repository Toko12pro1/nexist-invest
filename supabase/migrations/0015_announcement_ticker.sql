-- Announcement ticker: the scrolling strip at the top of the logged-in app.
--
-- New columns on announcements (existing rows keep working unchanged):
--   * expires_at      optional end of the announcement; after it nobody but an
--                     admin sees the row any more (null = never expires).
--   * kind            info | update | maintenance | festive | promo; sets the
--                     ticker's colour and icon label. Existing rows become 'info'.
--   * priority        higher first in the ticker (then the newest publish_at).
--   * show_in_ticker  false keeps an announcement off the strip (it still shows
--                     on the dashboard). Existing rows default to true.
--
-- Who sees what (announcements_select, replaced below):
--   * admins: every row, scheduled and expired included (Admin > Announcements);
--   * signed-in users: rows already published (publish_at <= now()), not yet
--     expired, and for their audience. audience = 'machine_holders' is now
--     enforced here, in the database: such a row is visible only to a user who
--     holds at least one active machine (user_machines.status = 'active'). The
--     subquery runs under the user's own user_machines policy, so it can only
--     ever look at her own machines. Before this migration the audience column
--     was stored but not applied anywhere.
--   * visitors who are not signed in: nothing (unchanged).
-- Writes stay admin-only (announcements_admin_write, unchanged).


-- ============================================================
-- COLUMNS
-- ============================================================
alter table public.announcements
  add column if not exists expires_at timestamptz,
  add column if not exists kind text not null default 'info',
  add column if not exists priority integer not null default 0,
  add column if not exists show_in_ticker boolean not null default true;

alter table public.announcements
  add constraint announcements_kind_check
    check (kind in ('info', 'update', 'maintenance', 'festive', 'promo')),
  add constraint announcements_expires_after_publish
    check (expires_at is null or expires_at > publish_at);


-- ============================================================
-- READ POLICY: published, unexpired, right audience (admins see all)
-- ============================================================
drop policy if exists announcements_select on public.announcements;

create policy announcements_select on public.announcements for select to authenticated
  using (
    public.is_admin()
    or (
      publish_at <= now()
      and (expires_at is null or expires_at > now())
      and (
        audience = 'all'
        or exists (
          select 1
            from public.user_machines um
           where um.user_id = (select auth.uid())
             and um.status = 'active'
        )
      )
    )
  );
