-- Public site text the owner edits in Admin -> Settings (today: the support
-- contact shown in the landing-page footer and the login help). Everyone may
-- read it, including visitors who are not signed in; only an admin may change it.

create table public.site_settings (
  key text primary key check (key in ('support_contact')),
  value text not null default '' check (length(value) <= 500),
  updated_at timestamptz not null default now()
);

insert into public.site_settings (key, value) values ('support_contact', '')
on conflict (key) do nothing;

alter table public.site_settings enable row level security;

create policy site_settings_public_select on public.site_settings for select to anon, authenticated
  using (true);

create policy site_settings_admin_update on public.site_settings for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());
