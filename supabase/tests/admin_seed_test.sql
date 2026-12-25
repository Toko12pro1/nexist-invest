-- The owner-admin seed (supabase/seed_admin.sql, gitignored) uses this exact
-- block with real values; here it runs with dummy ones against the real auth
-- schema, twice, to prove it creates a login-ready admin and is re-runnable.
begin;
\ir _helpers.psql
select no_plan();

create function tests.seed_admin(p_phone text, p_password text, p_email text)
returns void
language plpgsql
as $$
declare
  v_id uuid;
begin
  select id into v_id from auth.users where email = p_email;

  if v_id is null then
    v_id := gen_random_uuid();

    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    ) values (
      '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', p_email,
      extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
      '', '', '', '',
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('phone', p_phone, 'full_name', 'Nexis Admin'),
      now(), now()
    );

    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (
      gen_random_uuid(), v_id, v_id::text,
      jsonb_build_object('sub', v_id::text, 'email', p_email, 'email_verified', true),
      'email', now(), now(), now()
    );
  else
    update auth.users
       set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
           email_confirmed_at = coalesce(email_confirmed_at, now()),
           updated_at = now()
     where id = v_id;
  end if;

  update public.profiles set role = 'admin', phone = p_phone where id = v_id;
end;
$$;

select lives_ok(
  $$ select tests.seed_admin('+237699111222', 'first-pass', '237699111222@phone.nexisinvest.app') $$,
  'admin seed: creates the account on a fresh database'
);
select lives_ok(
  $$ select tests.seed_admin('+237699111222', 'second-pass', '237699111222@phone.nexisinvest.app') $$,
  'admin seed: running it again does not fail'
);

select is((select count(*)::int from auth.users where email = '237699111222@phone.nexisinvest.app'), 1,
  'admin seed: still exactly one auth user');
select is((select count(*)::int from auth.identities i join auth.users u on u.id = i.user_id
            where u.email = '237699111222@phone.nexisinvest.app' and i.provider = 'email'), 1,
  'admin seed: one email identity, so password sign-in works');
select ok((select encrypted_password = extensions.crypt('second-pass', encrypted_password)
             from auth.users where email = '237699111222@phone.nexisinvest.app'),
  'admin seed: the second run reset the password');
select is((select role from public.profiles where phone = '+237699111222'), 'admin',
  'admin seed: the profile is an admin');
select ok(exists (select 1 from public.wallets w join public.profiles p on p.id = w.user_id
                   where p.phone = '+237699111222'),
  'admin seed: the sign-up trigger created the wallet');

select * from finish();
rollback;
