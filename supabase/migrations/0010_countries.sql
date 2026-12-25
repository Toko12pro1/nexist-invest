-- Countries and per-country payment methods, managed by the admin.
--
-- 1. countries: the franc-CFA countries the platform can serve. Only Cameroon is
--    switched on; the admin enables others in Admin > Settings. Nigeria, Ghana
--    and France (in the sign-up picker before) are not CFA countries and are not
--    seeded: the currency check only allows XAF / XOF.
-- 2. payment_methods.country_iso: every method belongs to one country. The three
--    methods from 0001 are Cameroon's. Admins can now add methods (codes such as
--    'orange_money_ci') and delete ones nothing refers to.
-- 3. profiles.country_iso: set at sign-up from the phone's dial code. Sign-up
--    with a phone from a country that is not enabled is refused here, on the
--    server, whatever the sign-up page shows.


-- ============================================================
-- COUNTRIES
-- ============================================================
create table public.countries (
  iso2 text primary key check (iso2 ~ '^[A-Z]{2}$'),
  name text not null check (length(trim(name)) > 0),
  dial_code text not null check (dial_code ~ '^[0-9]{1,4}$'),
  currency text not null check (currency in ('XAF', 'XOF')),
  enabled boolean not null default false,
  sort_order integer not null default 0
);

-- CEMAC (XAF) and UEMOA (XOF), in the order of COUNTRIES in src/lib/phone.ts.
insert into public.countries (iso2, name, dial_code, currency, enabled, sort_order) values
  ('CM', 'Cameroon',                 '237', 'XAF', true,   1),
  ('CI', 'Côte d''Ivoire',           '225', 'XOF', false,  2),
  ('SN', 'Senegal',                  '221', 'XOF', false,  3),
  ('BJ', 'Benin',                    '229', 'XOF', false,  4),
  ('BF', 'Burkina Faso',             '226', 'XOF', false,  5),
  ('ML', 'Mali',                     '223', 'XOF', false,  6),
  ('NE', 'Niger',                    '227', 'XOF', false,  7),
  ('TG', 'Togo',                     '228', 'XOF', false,  8),
  ('GW', 'Guinea-Bissau',            '245', 'XOF', false,  9),
  ('GA', 'Gabon',                    '241', 'XAF', false, 10),
  ('CG', 'Congo',                    '242', 'XAF', false, 11),
  ('TD', 'Chad',                     '235', 'XAF', false, 12),
  ('CF', 'Central African Republic', '236', 'XAF', false, 13),
  ('GQ', 'Equatorial Guinea',        '240', 'XAF', false, 14);

alter table public.countries enable row level security;

-- Visitors (the sign-up page) and users see the countries that are switched on.
create policy countries_public_select on public.countries for select to anon, authenticated
  using (enabled);
create policy countries_admin_select on public.countries for select to authenticated
  using (public.is_admin());
create policy countries_admin_update on public.countries for update to authenticated
  using (public.is_admin()) with check (public.is_admin());


-- ============================================================
-- PAYMENT METHODS PER COUNTRY
-- The server that matches forwarded SMS reads
--   select code, country_iso, operator, account_number, deposits_enabled from payment_methods
-- (account_number = the merchant number the money lands on). Keep these names.
-- ============================================================
alter table public.payment_methods
  add column country_iso text not null default 'CM' references public.countries(iso2);

create index payment_methods_country_idx on public.payment_methods (country_iso, sort_order);

-- Updates were already allowed (0001). Admins may now also add and remove methods.
create policy payment_methods_admin_insert on public.payment_methods for insert to authenticated
  with check (public.is_admin());
create policy payment_methods_admin_delete on public.payment_methods for delete to authenticated
  using (public.is_admin());

-- A method that money has moved through stays: deposits, withdrawals and SMS
-- payments point to it. The foreign keys would refuse anyway; this says why.
-- Security definer so the check sees every row, not only those RLS shows.
create or replace function public.payment_methods_guard_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from deposits where method = old.code)
     or exists (select 1 from withdrawals where payout_method = old.code)
     or exists (select 1 from sms_payments where provider = old.code) then
    raise exception 'This payment method has deposits or withdrawals. Turn it off instead of deleting it.';
  end if;
  return old;
end;
$$;

create trigger payment_methods_guard_delete
  before delete on public.payment_methods
  for each row execute function public.payment_methods_guard_delete();

revoke execute on function public.payment_methods_guard_delete() from public, anon, authenticated;


-- ============================================================
-- PROFILES.COUNTRY_ISO
-- Null for accounts created without a phone (e.g. by an admin).
-- ============================================================
alter table public.profiles
  add column country_iso text references public.countries(iso2);

create index profiles_country_idx on public.profiles (country_iso);


-- ============================================================
-- SIGN-UP (replaces the 0001 version)
-- The country is the longest dial code the phone starts with. A phone from a
-- country that is missing or not enabled is refused, so the account is not
-- created (Supabase Auth reports "Database error saving new user").
-- Let through:
--   * no phone in raw_user_meta_data (accounts an admin creates by hand);
--   * raw_app_meta_data.country_check = 'skip', which only the service role can
--     set (Admin API createUser), for an account the owner opens on purpose.
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
  v_digits text;
  v_country_iso text;
  v_enabled boolean;
begin
  v_phone := nullif(trim(coalesce(new.raw_user_meta_data->>'phone', '')), '');

  if v_phone is not null then
    v_digits := regexp_replace(v_phone, '\D', '', 'g');

    select c.iso2, c.enabled into v_country_iso, v_enabled
      from countries c
     where v_digits <> '' and v_digits like c.dial_code || '%'
     order by length(c.dial_code) desc, c.sort_order, c.iso2
     limit 1;

    if coalesce(new.raw_app_meta_data->>'country_check', '') <> 'skip'
       and (v_country_iso is null or not coalesce(v_enabled, false)) then
      raise exception 'Sign-up is not available in this country yet.';
    end if;
  end if;

  insert into public.profiles (id, email, phone, full_name, country_iso)
  values (
    new.id,
    coalesce(new.email, ''),
    v_phone,
    new.raw_user_meta_data->>'full_name',
    v_country_iso
  );

  insert into public.wallets (user_id) values (new.id);

  return new;
end;
$$;


-- ============================================================
-- Data API privileges for the new table: 0009 granted on the tables that
-- existed then. Same statements again; RLS above still decides the rows.
-- ============================================================
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant select on all tables in schema public to anon;

grant usage, select on all sequences in schema public to authenticated, service_role;
