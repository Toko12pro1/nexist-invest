-- One-tap "quick pay" USSD codes for Mobile Money deposits.
--
-- There is no payment company in the loop. The customer sends Mobile Money to
-- the owner's merchant number themselves; the owner's phone forwards the
-- operator's payment SMS to /api/sms and the server credits the account (0004).
--
-- To save the customer dialling, each payment method may carry the operator's
-- own "send money" USSD code as a template, for example a code ending in
-- *{number}*{amount}#. The deposit page swaps in the merchant number (national
-- digits) and the amount in whole francs, and offers the result as a tel: link.
--
-- Nothing is seeded. We do not know each operator's exact transfer code, and a
-- wrong code would open the wrong menu or send money somewhere else. The owner
-- enters and tests the real code in Admin > Settings.
--
-- Access check: payment_methods_select (0001) lets every signed-in user read the
-- row, and payment_methods_admin_update (0001) is a row-level policy
--   for update to authenticated using (is_admin()) with check (is_admin())
-- with no column list. Table-level privileges cover columns added later, and no
-- migration grants column-level privileges on this table, so admins can already
-- update the new column and nobody else can. No policy or grant change needed.


-- ============================================================
-- payment_methods.ussd_template
-- NULL = no quick-pay code (the deposit page shows plain steps instead).
-- Otherwise 1-80 characters made only of digits, '*', '#', and the
-- placeholders {number} and {amount}. The admin page applies the same rule.
-- ============================================================
alter table public.payment_methods
  add column if not exists ussd_template text;

alter table public.payment_methods
  drop constraint if exists payment_methods_ussd_template_check;

alter table public.payment_methods
  add constraint payment_methods_ussd_template_check check (
    ussd_template is null
    or (
      char_length(ussd_template) between 1 and 80
      and ussd_template ~ '^([0-9*#]|\{number\}|\{amount\})+$'
    )
  );

comment on column public.payment_methods.ussd_template is
  'Operator USSD transfer code with {number} and {amount} placeholders, entered and tested by the owner. NULL = none.';


-- ============================================================
-- Retire user-created deposit requests.
-- Deposits are now credited from the operator's SMS (0004). A pending request
-- for the same money, approved later by an admin, would credit that payment a
-- second time, so users can no longer create requests. Existing rows and the
-- admin deposits page stay as they are. sms_credit_payment() and
-- approve_deposit() are security definer and are not affected by this policy.
-- ============================================================
drop policy if exists deposits_insert_pending on public.deposits;


-- ============================================================
-- The default instructions from 0001 tell users to put a "reference code" in
-- the transfer note. That reference no longer exists, so clear the text where
-- the owner has not changed it. Edited instructions are left alone.
-- ============================================================
update public.payment_methods
   set instructions = ''
 where (code = 'mtn_momo'
        and instructions = 'Send the exact amount to the MoMo number below and put your reference code in the transfer note.')
    or (code = 'orange_money'
        and instructions = 'Send the exact amount to the Orange Money number below and put your reference code in the transfer note.')
    or (code = 'bank_transfer'
        and instructions = 'Make a bank transfer to the account below and use your reference code as the payment reference.');
