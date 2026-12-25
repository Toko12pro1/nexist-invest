-- Wider machine scope and machine deletion.
--
-- 1. machines.category: besides the four renewable-energy types (solar, wind,
--    hydro, biogas) a machine can now be 'mining' (Bitcoin mining: the stake
--    pays for mining machines, their electricity and upkeep), 'agriculture' or
--    'real_estate'. The category is only a label; each machine's description,
--    written by the admin, says what the money actually funds.
-- 2. admin_delete_machine: lets an admin delete a machine nobody has bought.
--    A machine with investors (any user_machines row, whatever its status) is
--    kept, because purchases, payouts and the ledger point to it; deactivate it
--    instead.


-- ============================================================
-- CATEGORY CHECK CONSTRAINT
-- 0001 declared the check inline, so Postgres named it automatically
-- (normally machines_category_check). Look it up rather than trusting the
-- name: drop every check constraint on public.machines that covers the
-- category column, then add one with a fixed name. Safe to run twice.
-- ============================================================
do $$
declare
  v_name text;
begin
  for v_name in
    select con.conname
      from pg_constraint con
     where con.conrelid = 'public.machines'::regclass
       and con.contype = 'c'
       and exists (
         select 1
           from pg_attribute att
          where att.attrelid = con.conrelid
            and att.attnum = any (con.conkey)
            and att.attname = 'category'
       )
  loop
    execute format('alter table public.machines drop constraint %I', v_name);
  end loop;
end $$;

alter table public.machines
  add constraint machines_category_check
  check (category in ('solar', 'wind', 'hydro', 'biogas', 'mining', 'agriculture', 'real_estate'));


-- ============================================================
-- ADMIN DELETE MACHINE (admin only)
-- The FOR UPDATE lock orders this against a concurrent buy_machine: the
-- purchase's foreign-key check waits for the lock, so a machine can never be
-- deleted between the investor check and the delete.
-- ============================================================
create or replace function public.admin_delete_machine(p_machine_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid := auth.uid();
  v_machine machines;
begin
  if not public.is_admin() then raise exception 'Not authorized.'; end if;

  select * into v_machine from machines where id = p_machine_id for update;
  if not found then raise exception 'Machine not found.'; end if;

  if exists (select 1 from user_machines where machine_id = p_machine_id) then
    raise exception 'This machine has investors. Deactivate it instead.';
  end if;

  delete from machines where id = p_machine_id;

  insert into audit_logs (admin_id, action, target_table, target_id, reason, before_data)
  values (v_admin, 'delete_machine', 'machines', p_machine_id::text,
          'Deleted machine ' || v_machine.name,
          to_jsonb(v_machine));
end;
$$;


-- ============================================================
-- Permissions: signed-in users only; is_admin() gates the body.
-- ============================================================
revoke execute on function public.admin_delete_machine(uuid) from public, anon;
grant execute on function public.admin_delete_machine(uuid) to authenticated;
