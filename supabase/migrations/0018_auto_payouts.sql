-- 0018: machine payouts run by the database every morning (pg_cron), with an
-- admin on/off switch. The payout loop moves into payouts_run(), shared by the
-- admin's confirm_payouts() and the scheduled auto_run_payouts(), so both pay
-- exactly the same way: one batch per date (payout_batches.payout_date is
-- unique), wallet row locked, ledger written.

-- ============================================================
-- 1. SETTINGS
-- ============================================================
create table if not exists public.automation_settings (
  id integer primary key default 1 check (id = 1),
  auto_payouts_enabled boolean not null default true,
  last_run_at timestamptz,
  last_run_status text,
  last_run_dates date[] not null default '{}',
  last_run_total_cents bigint not null default 0,
  last_run_count integer not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);

insert into public.automation_settings (id) values (1) on conflict (id) do nothing;

alter table public.automation_settings enable row level security;

-- Reads go through RLS (admins only); writes only through the admin RPCs below.
grant select on public.automation_settings to authenticated;
grant select, insert, update, delete on public.automation_settings to service_role;

drop policy if exists automation_settings_admin_select on public.automation_settings;
create policy automation_settings_admin_select on public.automation_settings for select to authenticated
  using (public.is_admin());


-- ============================================================
-- 2. ONE DATE (internal)
-- Returns null when the date already has a batch (admin or an earlier run).
-- ============================================================
create or replace function public.payouts_run(p_date date, p_actor uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_batch_id uuid;
  v_total bigint := 0;
  v_count integer := 0;
  v_row record;
  v_balance bigint;
  v_new_balance bigint;
  v_interest bigint;
  v_principal bigint;
  v_final boolean;
begin
  -- One payout run at a time (admin click and the morning job).
  perform pg_advisory_xact_lock(hashtext('nexis.payouts_run'));

  insert into payout_batches (payout_date, status, created_by)
  values (p_date, 'confirmed', p_actor)
  on conflict (payout_date) do nothing
  returning id into v_batch_id;

  if v_batch_id is null then
    return null;
  end if;

  for v_row in
    select um.*
      from user_machines um
     where um.status = 'active'
       and um.next_payout_at::date <= p_date
       and not exists (
         select 1 from payouts po where po.user_machine_id = um.id and po.payout_date = p_date
       )
     for update
  loop
    v_final := v_row.cycles_paid + 1 >= v_row.term_cycles;
    v_interest := floor(v_row.price_paid_cents::numeric * v_row.rate_bps / 10000);
    v_principal := case when v_final then v_row.price_paid_cents else 0 end;
    continue when v_interest + v_principal <= 0;

    select balance_cents into v_balance from wallets where user_id = v_row.user_id for update;
    v_new_balance := v_balance;

    if v_interest > 0 then
      v_new_balance := v_new_balance + v_interest;
      insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
      values (v_row.user_id, v_interest, v_new_balance, 'machine_payout', 'user_machines', v_row.id::text);
    end if;

    if v_principal > 0 then
      v_new_balance := v_new_balance + v_principal;
      insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
      values (v_row.user_id, v_principal, v_new_balance, 'machine_capital_return', 'user_machines', v_row.id::text);
    end if;

    update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = v_row.user_id;

    insert into payouts (batch_id, user_machine_id, user_id, payout_date, amount_cents, principal_cents)
    values (v_batch_id, v_row.id, v_row.user_id, p_date, v_interest + v_principal, v_principal);

    update user_machines
       set cycles_paid = cycles_paid + 1,
           next_payout_at = next_payout_at + make_interval(days => v_row.period_days),
           status = case when v_final then 'completed' else status end
     where id = v_row.id;

    v_total := v_total + v_interest + v_principal;
    v_count := v_count + 1;
  end loop;

  update payout_batches set total_cents = v_total where id = v_batch_id;

  insert into audit_logs (admin_id, action, target_table, target_id, reason)
  values (p_actor,
          case when p_actor is null then 'auto_payouts' else 'confirm_payouts' end,
          'payout_batches', v_batch_id::text,
          case when p_actor is null then 'Automatic payouts for ' else 'Confirmed payouts for ' end
            || p_date || ', total: ' || v_total || ' cents');

  return jsonb_build_object('batch_id', v_batch_id, 'total_cents', v_total, 'count', v_count);
end;
$$;


-- ============================================================
-- 3. ADMIN CONFIRM (same signature and errors as 0017)
-- ============================================================
create or replace function public.confirm_payouts(
  p_date date,
  p_admin_id uuid default null  -- ignored; the admin is auth.uid()
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  if p_date is null then
    raise exception 'Choose a payout date.';
  end if;
  if p_date > (now() at time zone 'Africa/Douala')::date then
    raise exception 'Payouts cannot be confirmed for a future date.';
  end if;

  if public.payouts_run(p_date, auth.uid()) is null then
    raise exception 'Payouts for this date have already been confirmed.';
  end if;
end;
$$;


-- ============================================================
-- 4. THE MORNING RUN
-- Pays today (Cameroon) and catches up to 6 missed days, oldest first. The
-- first run after setup starts at today, never earlier.
-- ============================================================
create or replace function public.auto_run_payouts()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Africa/Douala')::date;
  v_enabled boolean;
  v_from date;
  v_day date;
  v_res jsonb;
  v_dates date[] := '{}';
  v_total bigint := 0;
  v_count integer := 0;
  v_status text;
begin
  select auto_payouts_enabled into v_enabled from automation_settings where id = 1;

  if not coalesce(v_enabled, false) then
    update automation_settings
       set last_run_at = now(), last_run_status = 'paused', last_run_dates = '{}',
           last_run_total_cents = 0, last_run_count = 0
     where id = 1;
    return jsonb_build_object('status', 'paused');
  end if;

  begin
    select greatest(v_today - 6, coalesce(max(payout_date) + 1, v_today))
      into v_from
      from payout_batches
     where payout_date <= v_today;

    v_day := v_from;
    while v_day <= v_today loop
      v_res := public.payouts_run(v_day, null);
      if v_res is not null then
        v_dates := v_dates || v_day;
        v_total := v_total + (v_res->>'total_cents')::bigint;
        v_count := v_count + (v_res->>'count')::integer;
      end if;
      v_day := v_day + 1;
    end loop;

    v_status := case when cardinality(v_dates) = 0 then 'nothing_due' else 'paid' end;
  exception when others then
    -- Everything paid in this run is rolled back with the error; record why.
    v_status := 'error: ' || left(sqlerrm, 200);
    v_dates := '{}';
    v_total := 0;
    v_count := 0;
  end;

  update automation_settings
     set last_run_at = now(), last_run_status = v_status, last_run_dates = v_dates,
         last_run_total_cents = v_total, last_run_count = v_count
   where id = 1;

  return jsonb_build_object('status', v_status, 'dates', to_jsonb(v_dates),
                            'total_cents', v_total, 'count', v_count);
end;
$$;


-- ============================================================
-- 5. ADMIN SWITCH AND "RUN NOW"
-- ============================================================
create or replace function public.admin_set_auto_payouts(p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;
  if p_enabled is null then raise exception 'Choose on or off.'; end if;

  update automation_settings
     set auto_payouts_enabled = p_enabled, updated_at = now(), updated_by = auth.uid()
   where id = 1;

  insert into audit_logs (admin_id, action, target_table, target_id, reason)
  values (auth.uid(), 'set_auto_payouts', 'automation_settings', '1',
          case when p_enabled then 'Automatic payouts on' else 'Automatic payouts paused' end);
end;
$$;

create or replace function public.admin_run_auto_payouts()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;
  return public.auto_run_payouts();
end;
$$;


-- ============================================================
-- 6. PERMISSIONS
-- ============================================================
revoke execute on function public.payouts_run(date, uuid) from public, anon, authenticated;
revoke execute on function public.auto_run_payouts() from public, anon, authenticated;
revoke execute on function public.confirm_payouts(date, uuid) from public, anon;
revoke execute on function public.admin_set_auto_payouts(boolean) from public, anon;
revoke execute on function public.admin_run_auto_payouts() from public, anon;

grant execute on function public.confirm_payouts(date, uuid) to authenticated;
grant execute on function public.admin_set_auto_payouts(boolean) to authenticated;
grant execute on function public.admin_run_auto_payouts() to authenticated;


-- ============================================================
-- 7. SCHEDULE: 05:05 UTC = 06:05 in Cameroon, every day
-- Skipped with a notice where pg_cron is not installed; the admin can still
-- press "Run now" or confirm a date by hand.
-- ============================================================
do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron is not available (%): daily payouts are not scheduled.', sqlerrm;
    return;
  end;

  perform cron.unschedule(jobid) from cron.job where jobname = 'nexis-daily-payouts';
  perform cron.schedule('nexis-daily-payouts', '5 5 * * *', 'select public.auto_run_payouts()');
exception when others then
  raise notice 'Could not schedule daily payouts (%).', sqlerrm;
end $$;
