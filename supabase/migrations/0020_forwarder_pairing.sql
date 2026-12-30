-- 0020: "Connect a phone" for the SMS forwarder.
--
-- The owner no longer types the server URL and the long shared secret into the
-- Android app. Admin > Payments creates a one-time pairing code (8 characters,
-- valid 10 minutes, shown once as text and as a QR code); the app sends it to
-- POST /api/sms/pair, which redeems it here and answers with the URL and the
-- secret.
--
--   * Only the SHA-256 of the normalised code is stored, never the code.
--   * One live code per admin: creating a new one ends the previous ones.
--   * Redeeming is service_role only (the API route) and rate-limited per
--     hashed client address: after 10 failed attempts in 10 minutes, every
--     attempt from that address is refused, even with a good code.
--   * Both tables are closed to anon and authenticated; the admin sees the
--     code once, in the RPC's answer, and the paired phone through its
--     heartbeats (sms_device_heartbeats).


-- ============================================================
-- 1. TABLES
-- ============================================================
create table public.forwarder_pairing_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  used_at timestamptz,
  used_by_device text check (used_by_device is null or char_length(used_by_device) between 1 and 128),
  check (expires_at <= created_at + interval '10 minutes')
);

create index forwarder_pairing_codes_open_idx on public.forwarder_pairing_codes (created_by)
  where used_at is null;
create index forwarder_pairing_codes_created_idx on public.forwarder_pairing_codes (created_at);

create table public.forwarder_pairing_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null check (char_length(ip_hash) between 1 and 128),
  attempted_at timestamptz not null default now(),
  ok boolean not null default false
);

create index forwarder_pairing_attempts_ip_idx on public.forwarder_pairing_attempts (ip_hash, attempted_at desc);
create index forwarder_pairing_attempts_time_idx on public.forwarder_pairing_attempts (attempted_at);

-- RLS on and no policy: nobody reads or writes these through the Data API.
alter table public.forwarder_pairing_codes enable row level security;
alter table public.forwarder_pairing_attempts enable row level security;

revoke all on public.forwarder_pairing_codes from public, anon, authenticated;
revoke all on public.forwarder_pairing_attempts from public, anon, authenticated;
grant select, insert, update, delete on public.forwarder_pairing_codes to service_role;
grant select, insert, update, delete on public.forwarder_pairing_attempts to service_role;


-- ============================================================
-- 2. INTERNAL HELPERS
-- ============================================================

-- ' k7p2-9xqm ' -> 'K7P29XQM': upper case, spaces and dashes removed.
create or replace function public.forwarder_pairing_normalize(p_code text)
returns text
language sql
immutable
set search_path = public
as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[[:space:]-]', '', 'g'));
$$;

-- What is stored: lowercase hex SHA-256 of the normalised code.
create or replace function public.forwarder_pairing_hash(p_code text)
returns text
language sql
immutable
set search_path = public
as $$
  select encode(sha256(convert_to(public.forwarder_pairing_normalize(p_code), 'UTF8')), 'hex');
$$;

-- 8 characters from 31 that cannot be misread: no 0/O, no 1/I/L.
-- Cryptographic randomness (pgcrypto); bytes 248-255 are dropped so that every
-- character is equally likely (248 = 8 x 31).
create or replace function public.forwarder_pairing_new_code()
returns text
language plpgsql
volatile
set search_path = public, extensions
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text := '';
  v_bytes bytea;
  v_byte integer;
  i integer;
begin
  while length(v_code) < 8 loop
    v_bytes := gen_random_bytes(16);
    for i in 0..15 loop
      v_byte := get_byte(v_bytes, i);
      if v_byte < 248 and length(v_code) < 8 then
        v_code := v_code || substr(v_alphabet, 1 + (v_byte % 31), 1);
      end if;
    end loop;
  end loop;
  return v_code;
end;
$$;


-- ============================================================
-- 3. ADMIN: CREATE A CODE
-- Returns {code, expires_at}. The code exists nowhere else afterwards.
-- ============================================================
create or replace function public.admin_create_forwarder_pairing_code()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_admin uuid := auth.uid();
  v_code text;
  v_id uuid;
  v_expires timestamptz;
  v_ended integer;
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  -- One live code per admin: a code still shown on another screen stops working.
  update forwarder_pairing_codes
     set expires_at = now()
   where created_by = v_admin
     and used_at is null
     and expires_at > now();
  get diagnostics v_ended = row_count;

  -- A code is worthless after 10 minutes; keep 90 days of them for the record.
  delete from forwarder_pairing_codes where created_at < now() - interval '90 days';

  loop
    v_code := public.forwarder_pairing_new_code();
    begin
      insert into forwarder_pairing_codes (code_hash, created_by)
      values (public.forwarder_pairing_hash(v_code), v_admin)
      returning id, expires_at into v_id, v_expires;
      exit;
    exception when unique_violation then
      -- Same hash as a code of the last 90 days (1 in 31^8): draw again.
      null;
    end;
  end loop;

  insert into audit_logs (admin_id, action, target_table, target_id, reason)
  values (v_admin, 'create_forwarder_pairing_code', 'forwarder_pairing_codes', v_id::text,
          'Phone pairing code created, valid 10 minutes'
            || case when v_ended > 0 then '; previous unused code ended' else '' end);

  return jsonb_build_object('code', v_code, 'expires_at', v_expires);
end;
$$;


-- ============================================================
-- 4. SERVICE ROLE: REDEEM A CODE (POST /api/sms/pair)
-- Returns {ok: true} or {ok: false, error: 'rate_limited' | 'invalid_code' |
-- 'expired' | 'used'}. Every call is recorded in forwarder_pairing_attempts.
-- p_ip_hash is the route's peppered hash of the client address, never an IP.
-- ============================================================
create or replace function public.forwarder_redeem_pairing_code(
  p_code text,
  p_device_id text,
  p_ip_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_ip text := coalesce(nullif(left(trim(coalesce(p_ip_hash, '')), 128), ''), 'unknown');
  v_device text := nullif(left(trim(coalesce(p_device_id, '')), 128), '');
  v_code text := left(public.forwarder_pairing_normalize(p_code), 64);
  v_failed integer;
  v_row forwarder_pairing_codes%rowtype;
  v_error text;
begin
  if v_device is null then raise exception 'Missing device id.'; end if;

  -- One attempt at a time per address, so parallel guesses cannot all slip
  -- under the limit.
  perform pg_advisory_xact_lock(hashtext('nexis.forwarder_pairing:' || v_ip));

  delete from forwarder_pairing_attempts where attempted_at < now() - interval '1 day';

  select count(*) into v_failed
    from forwarder_pairing_attempts
   where ip_hash = v_ip
     and not ok
     and attempted_at > now() - interval '10 minutes';

  if v_failed >= 10 then
    v_error := 'rate_limited';
  elsif v_code = '' then
    v_error := 'invalid_code';
  else
    select * into v_row
      from forwarder_pairing_codes
     where code_hash = public.forwarder_pairing_hash(v_code)
     for update;

    if not found then
      v_error := 'invalid_code';
    elsif v_row.used_at is not null then
      v_error := 'used';
    elsif v_row.expires_at <= now() then
      v_error := 'expired';
    else
      update forwarder_pairing_codes
         set used_at = now(), used_by_device = v_device
       where id = v_row.id;

      insert into audit_logs (admin_id, action, target_table, target_id, reason, after_data)
      values (null, 'forwarder_paired', 'forwarder_pairing_codes', v_row.id::text,
              'SMS forwarder phone paired with a pairing code',
              jsonb_build_object('device_id', v_device, 'code_created_by', v_row.created_by));
    end if;
  end if;

  insert into forwarder_pairing_attempts (ip_hash, ok) values (v_ip, v_error is null);

  if v_error is null then
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', v_error);
end;
$$;


-- ============================================================
-- 5. PERMISSIONS
-- ============================================================
revoke execute on function public.forwarder_pairing_normalize(text) from public, anon, authenticated;
revoke execute on function public.forwarder_pairing_hash(text) from public, anon, authenticated;
revoke execute on function public.forwarder_pairing_new_code() from public, anon, authenticated;
revoke execute on function public.forwarder_redeem_pairing_code(text, text, text) from public, anon, authenticated;
revoke execute on function public.admin_create_forwarder_pairing_code() from public, anon;

grant execute on function public.forwarder_redeem_pairing_code(text, text, text) to service_role;
grant execute on function public.admin_create_forwarder_pairing_code() to authenticated;
