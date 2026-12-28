-- Withdrawals per country.
--
-- 0010 gave every payment method a country (payment_methods.country_iso) and
-- every account the country of its phone (profiles.country_iso). The withdraw
-- page now lists only the methods of the customer's country; this makes the
-- server refuse the others too, whatever the client sends.
--
-- request_withdrawal is the 0002 version, copied verbatim, with one added check
-- (marked 0011 below): the payout method must belong to the user's country. A
-- profile without a country (an account made without a phone) counts as
-- Cameroon, the same fallback the withdraw and deposit pages use. A method with
-- withdrawals switched off is still refused by the 0002 check, with its 0002
-- message. Same signature, so the frontend call and the grants are unchanged.


-- ============================================================
-- REQUEST WITHDRAWAL (replaces the 0002 version)
-- The fee is computed here from withdrawal_rules; the client value is ignored.
-- ============================================================
create or replace function public.request_withdrawal(
  p_user_id uuid,
  p_amount_cents bigint,
  p_fee_cents bigint default null,  -- ignored; fee computed server-side
  p_promo_code text default null,
  p_payout_method text default null,
  p_payout_account text default null  -- E.164 number; defaults to the account's phone
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rules record;
  v_profile record;
  v_promo record;
  v_fee bigint;
  v_balance bigint;
  v_new_balance bigint;
  v_withdrawal_id uuid;
  v_promo_id uuid := null;
  v_payout_account text;
begin
  if p_user_id is distinct from auth.uid() then raise exception 'Not authorized.'; end if;

  if not exists (select 1 from feature_flags where key = 'withdrawals_enabled' and enabled) then
    raise exception 'Withdrawals are currently disabled.';
  end if;

  select * into v_rules from withdrawal_rules where id = 1;
  select * into v_profile from profiles where id = p_user_id;
  if v_profile.frozen then raise exception 'Your account is frozen.'; end if;

  if not exists (select 1 from payment_methods where code = p_payout_method and withdrawals_enabled) then
    raise exception 'Choose how you want to receive the money.';
  end if;
  -- 0011: only a method of the user's own country (no country = Cameroon).
  if not exists (
    select 1 from payment_methods
     where code = p_payout_method
       and country_iso = coalesce(v_profile.country_iso, 'CM')
  ) then
    raise exception 'This payout method is not available in your country.';
  end if;
  v_payout_account := coalesce(nullif(trim(p_payout_account), ''), v_profile.phone);
  if v_payout_account is null or v_payout_account !~ '^\+[0-9]{8,15}$' then
    raise exception 'Enter a valid phone number to receive the money.';
  end if;

  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'Invalid amount.'; end if;
  if p_amount_cents < v_rules.min_cents then raise exception 'Below minimum withdrawal.'; end if;
  if p_amount_cents > v_rules.max_cents then raise exception 'Above maximum withdrawal.'; end if;

  if not (extract(isodow from now())::smallint = any(v_rules.allowed_weekdays)) then
    raise exception 'Withdrawals are not available today.';
  end if;

  if v_rules.lock_days > 0 and exists (
    select 1 from deposits
     where user_id = p_user_id and status = 'approved'
       and reviewed_at > now() - make_interval(days => v_rules.lock_days)
  ) then
    raise exception 'Funds are locked for % days after a deposit.', v_rules.lock_days;
  end if;

  if v_rules.kyc_threshold_cents > 0 and p_amount_cents >= v_rules.kyc_threshold_cents
     and v_profile.kyc_status <> 'verified' then
    raise exception 'KYC verification required for this amount.';
  end if;

  v_fee := floor(p_amount_cents::numeric * v_rules.fee_bps / 10000) + v_rules.flat_fee_cents;

  if p_promo_code is not null and trim(p_promo_code) <> '' then
    select * into v_promo from promo_codes
     where code = upper(trim(p_promo_code)) and active and kind = 'fee_waiver'
       and (expires_at is null or expires_at > now())
       and (max_uses is null or uses < max_uses)
     for update;

    if found and not exists (
      select 1 from promo_redemptions where promo_id = v_promo.id and user_id = p_user_id
    ) then
      v_fee := greatest(0, v_fee - floor(v_fee::numeric * v_promo.waiver_bps / 10000));
      v_promo_id := v_promo.id;
      insert into promo_redemptions (promo_id, user_id) values (v_promo.id, p_user_id);
      update promo_codes set uses = uses + 1 where id = v_promo.id;
    end if;
  end if;

  v_fee := least(v_fee, p_amount_cents);

  select balance_cents into v_balance from wallets where user_id = p_user_id for update;
  if v_balance < p_amount_cents then raise exception 'Insufficient balance.'; end if;

  v_new_balance := v_balance - p_amount_cents;
  update wallets set balance_cents = v_new_balance, updated_at = now() where user_id = p_user_id;

  insert into withdrawals (user_id, amount_cents, fee_cents, net_cents, payout_method, payout_account, promo_id)
  values (p_user_id, p_amount_cents, v_fee, p_amount_cents - v_fee, p_payout_method, v_payout_account, v_promo_id)
  returning id into v_withdrawal_id;

  insert into ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
  values (p_user_id, -p_amount_cents, v_new_balance, 'withdrawal', 'withdrawals', v_withdrawal_id::text);
end;
$$;


-- ============================================================
-- Permissions, as in 0002: signed-in users only (never anonymous visitors).
-- create or replace keeps them; restated so this file is complete on its own.
-- ============================================================
revoke execute on function public.request_withdrawal(uuid, bigint, bigint, text, text, text) from public, anon;
grant execute on function public.request_withdrawal(uuid, bigint, bigint, text, text, text) to authenticated;
