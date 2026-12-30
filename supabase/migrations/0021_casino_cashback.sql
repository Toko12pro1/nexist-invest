-- 0021: daily casino cashback, and the owner's bet range (100 to 50 000 FCFA).
--
-- The admin sets the share of the day's casino profit the house keeps; the rest
-- is paid back the next morning to the players who lost money that day, in
-- proportion to what each of them lost.
--
-- The house can never end a day in the red because of cashback:
--   * the pool is a share of the day's profit, and is zero on a losing day;
--   * the pool is never larger than the profit, and the profit is never larger
--     than the sum of the losing players' net losses, so each share is smaller
--     than the loss it rewards.
-- A date is paid once: casino_cashback_runs.run_date is the primary key, and the
-- insert that claims it happens inside an advisory lock.

-- Cashback is a new kind of ledger entry.
alter table public.ledger_entries drop constraint if exists ledger_entries_entry_type_check;
alter table public.ledger_entries add constraint ledger_entries_entry_type_check check (entry_type in (
  'deposit', 'withdrawal', 'withdrawal_fee', 'withdrawal_refund', 'machine_purchase', 'machine_payout', 'machine_capital_return',
  'video_reward', 'task_reward', 'casino_stake', 'casino_win', 'promo_bonus', 'admin_adjustment',
  'referral_reward', 'casino_cashback'
));


-- ============================================================
-- 1. SETTINGS
-- house_keeps_bps = the share of the day's profit the house keeps.
-- 10000 (100 %) is the default: no cashback until the admin lowers it.
-- ============================================================
create table if not exists public.casino_cashback_settings (
  id integer primary key default 1 check (id = 1),
  house_keeps_bps integer not null default 10000 check (house_keeps_bps between 0 and 10000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);

insert into public.casino_cashback_settings (id) values (1) on conflict (id) do nothing;

alter table public.casino_cashback_settings enable row level security;

grant select on public.casino_cashback_settings to authenticated;
grant select, insert, update, delete on public.casino_cashback_settings to service_role;

drop policy if exists casino_cashback_settings_admin_select on public.casino_cashback_settings;
create policy casino_cashback_settings_admin_select on public.casino_cashback_settings for select to authenticated
  using (public.is_admin());


-- ============================================================
-- 2. ONE ROW PER DAY PAID
-- Also the record of what the house kept, for the admin page and the audit.
-- ============================================================
create table if not exists public.casino_cashback_runs (
  run_date date primary key,
  house_keeps_bps integer not null,
  house_profit_cents bigint not null default 0,
  cashback_cents bigint not null default 0,
  player_count integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.casino_cashback_runs enable row level security;

grant select on public.casino_cashback_runs to authenticated;
grant select, insert, update, delete on public.casino_cashback_runs to service_role;

drop policy if exists casino_cashback_runs_admin_select on public.casino_cashback_runs;
create policy casino_cashback_runs_admin_select on public.casino_cashback_runs for select to authenticated
  using (public.is_admin());


-- ============================================================
-- 3. PAY ONE DAY (internal)
-- Returns null when the date was already paid.
--
-- A Mines round that is still open has its stake recorded and no payout yet, so
-- counting it would overstate both the profit and the player's loss: those
-- rounds are left for the day they are cashed out or lost.
-- ============================================================
create or replace function public.casino_cashback_run(p_date date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_keeps integer;
  v_profit bigint;
  v_pool bigint;
  v_losses bigint;
  v_row record;
  v_share bigint;
  v_balance bigint;
  v_new_balance bigint;
  v_paid bigint := 0;
  v_count integer := 0;
begin
  if p_date is null then raise exception 'Choose a date.'; end if;

  -- One cashback run at a time (the morning job and an admin "run now").
  perform pg_advisory_xact_lock(hashtext('nexis.casino_cashback'));

  select house_keeps_bps into v_keeps from casino_cashback_settings where id = 1;
  v_keeps := coalesce(v_keeps, 10000);

  -- The day is Cameroon's, not UTC's.
  select coalesce(sum(stake_cents - payout_cents), 0)
    into v_profit
    from casino_rounds
   where (created_at at time zone 'Africa/Douala')::date = p_date
     and coalesce(result->>'status', 'done') <> 'active';

  v_pool := floor(greatest(v_profit, 0)::numeric * (10000 - v_keeps) / 10000);

  insert into casino_cashback_runs (run_date, house_keeps_bps, house_profit_cents)
  values (p_date, v_keeps, v_profit)
  on conflict (run_date) do nothing;

  if not found then
    return null;
  end if;

  if v_pool > 0 then
    -- Everything the players who ended the day down lost between them. The
    -- profit can never exceed it, because the winners only reduce the profit.
    select coalesce(sum(loss_cents), 0) into v_losses from (
      select sum(stake_cents - payout_cents) as loss_cents
        from casino_rounds
       where (created_at at time zone 'Africa/Douala')::date = p_date
         and coalesce(result->>'status', 'done') <> 'active'
       group by user_id
      having sum(stake_cents - payout_cents) > 0
    ) losers;

    if v_losses > 0 then
      for v_row in
        select user_id, sum(stake_cents - payout_cents) as loss_cents
          from casino_rounds
         where (created_at at time zone 'Africa/Douala')::date = p_date
           and coalesce(result->>'status', 'done') <> 'active'
         group by user_id
        having sum(stake_cents - payout_cents) > 0
         order by user_id
      loop
        -- Rounded down, so the shares together never exceed the pool.
        v_share := floor(v_pool::numeric * v_row.loss_cents / v_losses);
        continue when v_share <= 0;

        select balance_cents into v_balance from wallets where user_id = v_row.user_id for update;

        v_new_balance := v_balance + v_share;
        update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = v_row.user_id;

        insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
        values (v_row.user_id, v_share, v_new_balance, 'casino_cashback', 'casino_cashback_runs', p_date::text);

        v_paid := v_paid + v_share;
        v_count := v_count + 1;
      end loop;
    end if;
  end if;

  update casino_cashback_runs
     set cashback_cents = v_paid, player_count = v_count
   where run_date = p_date;

  if v_paid > 0 then
    insert into audit_logs (admin_id, action, target_table, target_id, reason, after_data)
    values (null, 'casino_cashback', 'casino_cashback_runs', p_date::text,
            'Cashback for ' || p_date || ': ' || v_paid || ' cents to ' || v_count || ' players',
            jsonb_build_object('house_keeps_bps', v_keeps, 'house_profit_cents', v_profit,
                               'cashback_cents', v_paid, 'player_count', v_count));
  end if;

  return jsonb_build_object('run_date', p_date, 'house_profit_cents', v_profit,
                            'cashback_cents', v_paid, 'player_count', v_count);
end;
$$;


-- ============================================================
-- 4. THE MORNING RUN
-- Pays yesterday (Cameroon), and catches up to 6 missed days, oldest first. A
-- day is only ever paid after it has ended, so every round of that day counts.
-- ============================================================
create or replace function public.casino_cashback_auto()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yesterday date := (now() at time zone 'Africa/Douala')::date - 1;
  v_from date;
  v_day date;
  v_res jsonb;
  v_dates date[] := '{}';
  v_total bigint := 0;
  v_count integer := 0;
begin
  select greatest(v_yesterday - 6, coalesce(max(run_date) + 1, v_yesterday))
    into v_from
    from casino_cashback_runs
   where run_date <= v_yesterday;

  v_day := v_from;
  while v_day <= v_yesterday loop
    v_res := public.casino_cashback_run(v_day);
    if v_res is not null then
      v_dates := v_dates || v_day;
      v_total := v_total + (v_res->>'cashback_cents')::bigint;
      v_count := v_count + (v_res->>'player_count')::integer;
    end if;
    v_day := v_day + 1;
  end loop;

  return jsonb_build_object('dates', to_jsonb(v_dates), 'cashback_cents', v_total, 'player_count', v_count);
end;
$$;


-- ============================================================
-- 5. ADMIN
-- ============================================================
create or replace function public.admin_set_casino_cashback(p_house_keeps_bps integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;
  if p_house_keeps_bps is null or p_house_keeps_bps < 0 or p_house_keeps_bps > 10000 then
    raise exception 'The house share must be between 0 and 100 percent.';
  end if;

  update casino_cashback_settings
     set house_keeps_bps = p_house_keeps_bps, updated_at = now(), updated_by = auth.uid()
   where id = 1;

  insert into audit_logs (admin_id, action, target_table, target_id, reason, after_data)
  values (auth.uid(), 'set_casino_cashback', 'casino_cashback_settings', '1',
          'House keeps ' || (p_house_keeps_bps / 100.0) || '% of the daily casino profit',
          jsonb_build_object('house_keeps_bps', p_house_keeps_bps));
end;
$$;

create or replace function public.admin_run_casino_cashback()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;
  return public.casino_cashback_auto();
end;
$$;


-- ============================================================
-- 6. PERMISSIONS
-- ============================================================
revoke execute on function public.casino_cashback_run(date) from public, anon, authenticated;
revoke execute on function public.casino_cashback_auto() from public, anon, authenticated;
revoke execute on function public.admin_set_casino_cashback(integer) from public, anon;
revoke execute on function public.admin_run_casino_cashback() from public, anon;

grant execute on function public.admin_set_casino_cashback(integer) to authenticated;
grant execute on function public.admin_run_casino_cashback() to authenticated;


-- ============================================================
-- 7. THE OWNER'S BET RANGE: 100 to 50 000 FCFA on every game
-- The admin can still change either, per game, in Admin -> Casino.
-- ============================================================
update public.casino_games set min_bet_cents = 10000, max_bet_cents = 5000000;

-- The wheel's top segment pays 10x, so a cap below 10 x the maximum bet would
-- quietly lower its return to player. Lift it with the new maximum.
update public.casino_games
   set max_win_cents = 50000000
 where slug = 'wheel' and max_win_cents is not null and max_win_cents < 50000000;


-- ============================================================
-- 8. SCHEDULE: 05:20 UTC = 06:20 in Cameroon, every day
-- After the payout job (05:05), and after midnight in Cameroon, so the day it
-- pays is complete. Skipped with a notice where pg_cron is not installed.
-- ============================================================
do $$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron is not available (%): daily cashback is not scheduled.', sqlerrm;
    return;
  end;

  perform cron.unschedule(jobid) from cron.job where jobname = 'nexis-casino-cashback';
  perform cron.schedule('nexis-casino-cashback', '20 5 * * *', 'select public.casino_cashback_auto()');
exception when others then
  raise notice 'Could not schedule daily cashback (%).', sqlerrm;
end $$;
