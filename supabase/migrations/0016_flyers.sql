-- Flyers: promotional banners the owner designs and schedules in Admin -> Flyers.
-- They slide through the carousel at the top of the user dashboard
-- (src/components/flyers/, rendered by src/components/home/PromoCarousel.tsx).
--
-- One message per flyer: a short title, an optional one-line subtitle and at most one
-- button that links inside the app. The background is a design preset painted by the
-- app (no image needed); optionally a photo sits on the right of the flyer, either
-- one of the site's own photos (public/images, credited in src/lib/photo-credits.ts)
-- or an image the owner uploads to the public "flyers" Storage bucket.
--
--   image_path = null                         preset only
--   image_path = 'site:/images/hero-solar.jpg' a photo shipped with the site
--   image_path = '2026/1735400000-ab12cd.webp' an object in the "flyers" bucket
--
-- Users read live flyers only (active and inside their window); admins do everything.

create table public.flyers (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 40),
  subtitle text check (subtitle is null or char_length(subtitle) between 1 and 80),
  cta_label text check (cta_label is null or char_length(btrim(cta_label)) between 1 and 24),
  -- Internal paths only: '/' or '/x...'. No '//' (protocol-relative), no backslash
  -- (browsers read '/\host' as '//host'), no spaces or control characters.
  cta_href text check (cta_href is null or cta_href ~ '^/([^/\\[:space:][:cntrl:]][^\\[:space:][:cntrl:]]*)?$'),
  design text not null default 'emerald'
    check (design in ('emerald', 'gold', 'sapphire', 'crimson', 'violet', 'solar')),
  -- Optional override of the preset's accent colour, '#rrggbb'.
  accent text check (accent is null or accent ~ '^#[0-9A-Fa-f]{6}$'),
  -- A site photo ('site:/images/<name>.<ext>') or a "flyers" bucket object path.
  image_path text check (
    image_path is null
    or image_path ~ '^site:/images/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$'
    or image_path ~ '^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*\.(jpg|jpeg|png|webp)$'
  ),
  -- null = shown in every language; otherwise only to users reading that language.
  locale text check (locale is null or locale in ('fr', 'en', 'es', 'de', 'it')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint flyers_window_check check (ends_at is null or ends_at > starts_at),
  -- A button has both a label and a link, or neither.
  constraint flyers_cta_pair_check check ((cta_label is null) = (cta_href is null))
);

create index flyers_live_idx on public.flyers (sort_order, created_at) where active;

-- created_by / created_at never change; updated_at follows every edit.
create or replace function public.flyers_touch()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.flyers_touch() from public, anon, authenticated;

create trigger flyers_touch
before update on public.flyers
for each row execute function public.flyers_touch();

alter table public.flyers enable row level security;

create policy flyers_live_select on public.flyers for select to authenticated
  using (active and starts_at <= now() and (ends_at is null or ends_at > now()));

create policy flyers_admin_all on public.flyers for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Data API privileges (0009 covered the tables that existed then). RLS above decides
-- the rows; visitors who are not signed in get nothing.
revoke all on public.flyers from anon;
grant select, insert, update, delete on public.flyers to authenticated, service_role;


-- ============================================================
-- Storage: the public "flyers" bucket for uploaded flyer images.
-- Anyone may read (the dashboard loads them by public URL); only an admin may add,
-- replace or delete. JPEG, PNG or WebP, at most 1.5 MB (the admin page also shrinks
-- large photos before uploading).
--
-- Written defensively so the migration also runs on a database without the Storage
-- service (the CI test database starts Postgres only): every step checks that the
-- storage schema and columns exist, and a policy that cannot be created raises a
-- WARNING instead of failing the migration. Without its policies the bucket stays
-- closed to uploads, which is the safe way to fail. Safe to run again.
-- ============================================================
do $storage$
declare
  v_has_limits boolean;
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice '0016: no storage schema here; the flyers bucket was not created';
    return;
  end if;

  select count(*) = 3 into v_has_limits
    from information_schema.columns
   where table_schema = 'storage' and table_name = 'buckets'
     and column_name in ('public', 'file_size_limit', 'allowed_mime_types');

  if v_has_limits then
    execute $sql$
      insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('flyers', 'flyers', true, 1572864, array['image/jpeg', 'image/png', 'image/webp'])
      on conflict (id) do update
        set public = excluded.public,
            file_size_limit = excluded.file_size_limit,
            allowed_mime_types = excluded.allowed_mime_types
    $sql$;
  else
    execute $sql$
      insert into storage.buckets (id, name) values ('flyers', 'flyers')
      on conflict (id) do nothing
    $sql$;
  end if;

  begin
    execute 'drop policy if exists flyers_public_read on storage.objects';
    execute 'drop policy if exists flyers_admin_insert on storage.objects';
    execute 'drop policy if exists flyers_admin_update on storage.objects';
    execute 'drop policy if exists flyers_admin_delete on storage.objects';

    execute $sql$
      create policy flyers_public_read on storage.objects for select to anon, authenticated
        using (bucket_id = 'flyers')
    $sql$;
    execute $sql$
      create policy flyers_admin_insert on storage.objects for insert to authenticated
        with check (
          bucket_id = 'flyers'
          and public.is_admin()
          and name ~ '^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*\.(jpg|jpeg|png|webp)$'
        )
    $sql$;
    execute $sql$
      create policy flyers_admin_update on storage.objects for update to authenticated
        using (bucket_id = 'flyers' and public.is_admin())
        with check (
          bucket_id = 'flyers'
          and public.is_admin()
          and name ~ '^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*\.(jpg|jpeg|png|webp)$'
        )
    $sql$;
    execute $sql$
      create policy flyers_admin_delete on storage.objects for delete to authenticated
        using (bucket_id = 'flyers' and public.is_admin())
    $sql$;
  exception when insufficient_privilege then
    raise warning '0016: could not create the storage policies for the flyers bucket (%). Create them in Storage -> Policies: read for everyone, insert/update/delete for public.is_admin().', sqlerrm;
  end;
end
$storage$;
