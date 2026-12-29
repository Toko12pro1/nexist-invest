#!/usr/bin/env bash
# Concurrency tests: two real database sessions doing the same thing at the
# same instant, against the CI database. Run by .github/workflows/db-tests.yml
# after the pgTAP files. Needs DB_URL.
#
# How a race is run: this script takes an advisory lock (the "starting gate"),
# starts two psql sessions that each queue on that lock, waits until both are
# queued, then kills the gate. Both sessions wake together and run their call.
# Each keeps its transaction open for one second afterwards, so the slower one
# has to wait on the faster one's row locks instead of slipping in after it
# has committed.
#
# Unlike the pgTAP files (which roll back), this script commits. The database
# is thrown away with the CI job.
#
#  1. two users claim the same Mobile Money transaction id      -> credited once
#  2. a claim and the SMS for that id arrive together           -> credited once, to the claimer
#  3. a deposit-request pickup and another user's claim collide -> credited once,
#     to the account whose registered number paid (0012)
#  4. two withdrawals from one wallet                           -> balance never below 0
#  5. two purchases of a max_per_user = 1 machine               -> at most one machine
#  6. two claims of the same (fully watched) video reward       -> paid once
#  7. two different tasks at once, daily_cap = 1                -> one paid
#  and finally: every wallet equals its ledger.

set -uo pipefail
: "${DB_URL:?set DB_URL to the local database URL}"

here=$(cd "$(dirname "$0")" && pwd)
. "$here/lib.sh"

GATE=424242
FAILED=0
WORK=$(mktemp -d)

q() { psql "$DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 "$@"; }

check() {  # check <race> <what> <actual> <expected>
  if [ "$3" = "$4" ]; then
    echo "ok   - $1: $2"
  else
    echo "FAIL - $1: $2 (got '$3', expected '$4')"
    annotate "race: $1" "$2 - got '$3', expected '$4'"
    FAILED=1
  fi
}

wait_for() {  # wait_for <sql returning one value> <value>; up to 20 s
  local i
  for i in $(seq 1 200); do
    [ "$(q -c "$1" 2>/dev/null)" = "$2" ] && return 0
    sleep 0.1
  done
  return 1
}

# race <name> <sql for session A> <sql for session B>
# Sets RC_A RC_B (psql exit codes) and OUT_A OUT_B (their output).
race() {
  local name=$1 gate_pid pid_a pid_b
  RC_A=99; RC_B=99; OUT_A=""; OUT_B=""

  PGAPPNAME=race-gate psql "$DB_URL" -X -q \
    -c "select pg_advisory_lock($GATE)" -c "select pg_sleep(120)" >/dev/null 2>&1 &
  gate_pid=$!
  if ! wait_for "select count(*) from pg_locks where locktype = 'advisory' and objid = $GATE and objsubid = 1 and granted" 1; then
    check "$name" "the starting gate was taken" "no" "yes"
    kill "$gate_pid" 2>/dev/null
    return
  fi

  printf 'begin;\nselect pg_advisory_xact_lock_shared(%s);\n%s\nselect pg_sleep(1);\ncommit;\n' "$GATE" "$2" \
    | psql "$DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 >"$WORK/a.out" 2>&1 &
  pid_a=$!
  printf 'begin;\nselect pg_advisory_xact_lock_shared(%s);\n%s\nselect pg_sleep(1);\ncommit;\n' "$GATE" "$3" \
    | psql "$DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 >"$WORK/b.out" 2>&1 &
  pid_b=$!

  if ! wait_for "select count(*) from pg_locks where locktype = 'advisory' and objid = $GATE and objsubid = 1 and not granted" 2; then
    check "$name" "both sessions queued at the starting gate" "no" "yes"
  fi
  q -c "select pg_terminate_backend(pid) from pg_stat_activity where application_name = 'race-gate'" >/dev/null

  wait "$pid_a"; RC_A=$?
  wait "$pid_b"; RC_B=$?
  wait "$gate_pid" 2>/dev/null
  OUT_A=$(cat "$WORK/a.out")
  OUT_B=$(cat "$WORK/b.out")
  echo "--- $name / session A (exit $RC_A)"; printf '%s\n' "$OUT_A"
  echo "--- $name / session B (exit $RC_B)"; printf '%s\n' "$OUT_B"
}

as_user() {  # SQL prefix: act as a signed-in user inside the racer's transaction
  printf "select set_config('request.jwt.claims', '{\"sub\":\"%s\",\"role\":\"authenticated\"}', true);\nset local role authenticated;\n" "$1"
}
as_service() {
  printf "select set_config('request.jwt.claims', '{\"role\":\"service_role\"}', true);\nset local role service_role;\n"
}
has() { if grep -qF "$2" <<< "$1"; then echo yes; else echo no; fi; }

U1=c0000000-0000-4000-8000-000000000001   # race 1
U2=c0000000-0000-4000-8000-000000000002   # race 1
U3=c0000000-0000-4000-8000-000000000003   # race 2
U4=c0000000-0000-4000-8000-000000000004   # race 4
U5=c0000000-0000-4000-8000-000000000005   # race 3, pays from her registered number
U6=c0000000-0000-4000-8000-000000000006   # race 3, claims the same id
U7=c0000000-0000-4000-8000-000000000007   # race 5
U8=c0000000-0000-4000-8000-000000000008   # race 6
U9=c0000000-0000-4000-8000-000000000009   # race 7
MACHINE=d0000000-0000-4000-8000-000000000001
VIDEO=d0000000-0000-4000-8000-000000000002
TASK1=d0000000-0000-4000-8000-000000000003
TASK2=d0000000-0000-4000-8000-000000000004


# ------------------------------------------------------------------ setup ---

echo "::group::setup"
if ! q <<SQL
-- Phone sign-up emails: since 0012 profiles.phone is derived from them.
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
select '00000000-0000-0000-0000-000000000000', u.id::uuid, 'authenticated', 'authenticated',
       u.email, '', now(), now(), now(), '{"provider":"email","providers":["email"]}'::jsonb,
       jsonb_build_object('full_name', u.email)
  from (values
    ('$U1', '237690009001@phone.nexisinvest.app', '+237690009001'),
    ('$U2', '237690009002@phone.nexisinvest.app', '+237690009002'),
    ('$U3', '237690009003@phone.nexisinvest.app', '+237690009003'),
    ('$U4', '237690009004@phone.nexisinvest.app', '+237690009004'),
    ('$U5', '237690009005@phone.nexisinvest.app', '+237690009005'),
    ('$U6', '237690009006@phone.nexisinvest.app', '+237690009006'),
    ('$U7', '237690009007@phone.nexisinvest.app', '+237690009007'),
    ('$U8', '237690009008@phone.nexisinvest.app', '+237690009008'),
    ('$U9', '237690009009@phone.nexisinvest.app', '+237690009009')
  ) as u(id, email, phone);

-- Money in, the way an admin adjustment writes it: wallet and ledger together.
with f(id, cents) as (values ('$U7'::uuid, 250000::bigint)),
     w as (update public.wallets w set balance_cents = w.balance_cents + f.cents
             from f where w.user_id = f.id returning w.user_id, w.balance_cents)
insert into public.ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
select w.user_id, f.cents, w.balance_cents, 'admin_adjustment', 'race-test', 'fund'
  from w join f on f.id = w.user_id;

-- U4 withdraws, so U4's money is a real (approved) deposit: since 0017 an
-- account must have had one before it can withdraw.
with d as (insert into public.deposits (user_id, amount_cents, method, reference, status, reviewed_at)
           values ('$U4', 500000, 'mtn_momo', 'RACE-DEP-U4', 'approved', now()) returning id, user_id, amount_cents),
     w as (update public.wallets w set balance_cents = w.balance_cents + d.amount_cents
             from d where w.user_id = d.user_id returning w.user_id, w.balance_cents)
insert into public.ledger_entries (user_id, amount_cents, balance_after_cents, entry_type, ref_type, ref_id)
select w.user_id, d.amount_cents, w.balance_cents, 'deposit', 'deposits', d.id::text
  from w join d on d.user_id = w.user_id;

update public.feature_flags set enabled = true where key = 'withdrawals_enabled';

insert into public.machines (id, name, category, price_cents, rate_bps, period_days, term_cycles, max_per_user)
values ('$MACHINE', 'Race machine', 'solar', 100000, 500, 7, 4, 1);
insert into public.videos (id, title, url, duration_sec, reward_cents)
values ('$VIDEO', 'Race video', 'https://example.com/race', 30, 5000);
-- U8 started the video a minute ago (as start_video_view records it), so the watch time is met.
insert into public.video_watch_sessions (user_id, video_id, started_at)
values ('$U8', '$VIDEO', now() - interval '1 minute');
insert into public.tasks (id, title, reward_cents, daily_cap)
values ('$TASK1', 'Race task 1', 3000, 1), ('$TASK2', 'Race task 2', 3000, 1);

-- Payments waiting for an owner (no request, no claim yet).
begin;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select public.sms_record_payment('orange_money', 'RACE0001TX', 250000, '+237655009001', 'PAYER',
                                 '+237699000000', now(), 'race 1', 'OrangeMoney');
select public.sms_record_payment('mtn_momo', 'RACE0003TX', 300000, '+237690009005', 'RACE5',
                                 '+237699000000', now(), 'race 3', 'MobileMoney');
commit;
SQL
then
  echo "::endgroup::"
  annotate "race: setup" "could not create the race fixtures (see the log)"
  annotate_flush
  exit 1
fi
echo "::endgroup::"
check setup "RACE0001TX is waiting for an owner" \
  "$(q -c "select status from public.sms_payments where transaction_id = 'RACE0001TX'")" unmatched
check setup "RACE0003TX is waiting for an owner (registered number, no request)" \
  "$(q -c "select status from public.sms_payments where transaction_id = 'RACE0003TX'")" unmatched


# ----------------------------------------- 1. two users, one transaction id --

R=claim-same-id
race "$R" \
  "$(as_user $U1)select public.sms_claim_payment('$U1', 'RACE0001TX');" \
  "$(as_user $U2)select public.sms_claim_payment('$U2', 'RACE0001TX');"
# Since 0017 a refused claim is returned ({"status": "error", ...}), not raised,
# so both sessions exit 0: count the credited answers instead.
credited_a=$(has "$OUT_A" '"status": "credited"')
credited_b=$(has "$OUT_B" '"status": "credited"')
check $R "both sessions finish" "$RC_A/$RC_B" "0/0"
check $R "exactly one of the two claims is credited" \
  "$(( $([ "$credited_a" = yes ] && echo 1 || echo 0) + $([ "$credited_b" = yes ] && echo 1 || echo 0) ))" 1
if [ "$credited_a" = yes ]; then winner=$U1; loser_out=$OUT_B; else winner=$U2; loser_out=$OUT_A; fi
check $R "the other is told the id was already used" "$(has "$loser_out" 'This transaction has already been used.')" yes
check $R "one credited payment row" \
  "$(q -c "select count(*) from public.sms_payments where transaction_id = 'RACE0001TX' and status = 'credited'")" 1
check $R "the money went to the session that succeeded" \
  "$(q -c "select matched_user_id from public.sms_payments where transaction_id = 'RACE0001TX'")" "$winner"
check $R "one deposit" "$(q -c "select count(*) from public.deposits where reference like 'SMS-ORA-RACE0001TX%'")" 1
check $R "one deposit ledger entry across both users" \
  "$(q -c "select count(*) from public.ledger_entries where entry_type = 'deposit' and user_id in ('$U1', '$U2')")" 1
check $R "the two wallets together hold exactly the SMS amount" \
  "$(q -c "select sum(balance_cents) from public.wallets where user_id in ('$U1', '$U2')")" 250000


# ------------------------------------------- 2. claim and SMS at once --------

R=claim-vs-sms
race "$R" \
  "$(as_user $U3)select public.sms_claim_payment('$U3', 'RACE0002TX');" \
  "$(as_service)select public.sms_record_payment('orange_money', 'RACE0002TX', 180000, '+237655009002', 'FRIEND', '+237699000000', now(), 'race 2', 'OrangeMoney');"
check $R "both sessions succeed" "$RC_A/$RC_B" "0/0"
check $R "the payment is credited to the claimer" \
  "$(q -c "select status || ' ' || matched_user_id from public.sms_payments where transaction_id = 'RACE0002TX'")" "credited $U3"
check $R "the claimer is credited once" "$(q -c "select balance_cents from public.wallets where user_id = '$U3'")" 180000
check $R "one deposit" "$(q -c "select count(*) from public.deposits where reference like 'SMS-ORA-RACE0002TX%'")" 1
# SMS-first order credits straight from the claim call and leaves no sms_claims
# row; claim-first leaves one marked 'matched'. Either way nothing stays pending.
check $R "no claim is left pending" \
  "$(q -c "select count(*) from public.sms_claims where user_id = '$U3' and transaction_id = 'RACE0002TX' and status = 'pending'")" 0


# ------------------------------ 3. request pickup vs someone else's claim ----

R=request-vs-claim
race "$R" \
  "$(as_user $U5)select public.sms_open_deposit_request('$U5', 'mtn_momo', 300000);" \
  "$(as_user $U6)select public.sms_claim_payment('$U6', 'RACE0003TX');"
check $R "one credited payment row" \
  "$(q -c "select count(*) from public.sms_payments where transaction_id = 'RACE0003TX' and status = 'credited'")" 1
check $R "one deposit" "$(q -c "select count(*) from public.deposits where reference like 'SMS-MTN-RACE0003TX%'")" 1
check $R "the two wallets together hold exactly the SMS amount" \
  "$(q -c "select sum(balance_cents) from public.wallets where user_id in ('$U5', '$U6')")" 300000
# The money came from U5's registered number, so U6's claim can never win
# (0012): it is refused whether it runs before or after U5's pickup.
check $R "the money went to the account whose registered number paid" \
  "$(q -c "select matched_user_id from public.sms_payments where transaction_id = 'RACE0003TX'")" "$U5"
check $R "the payer's request is fulfilled with the SMS amount" \
  "$(q -c "select status || ' ' || credited_amount_cents from public.sms_deposit_requests where user_id = '$U5'")" "fulfilled 300000"
refused=no
if [ "$(has "$OUT_B" 'This transaction has already been used.')" = yes ] \
   || [ "$(has "$OUT_B" 'registered to another account')" = yes ]; then refused=yes; fi
check $R "the other claimant is refused" "$refused" yes
check $R "the other claimant's wallet is untouched" \
  "$(q -c "select balance_cents from public.wallets where user_id = '$U6'")" 0


# ------------------------------------------- 4. two withdrawals, one wallet --

R=double-withdrawal
race "$R" \
  "$(as_user $U4)select public.request_withdrawal('$U4', 400000, null, null, 'mtn_momo', null);" \
  "$(as_user $U4)select public.request_withdrawal('$U4', 400000, null, null, 'mtn_momo', null);"
check $R "exactly one 4 000 FCFA withdrawal from 5 000 FCFA succeeds" "$(( (RC_A == 0) + (RC_B == 0) ))" 1
check $R "the other is refused for insufficient balance" \
  "$(has "$OUT_A$OUT_B" 'Insufficient balance.')" yes
check $R "the wallet holds the remaining 1 000 FCFA" "$(q -c "select balance_cents from public.wallets where user_id = '$U4'")" 100000
check $R "one withdrawal row" "$(q -c "select count(*) from public.withdrawals where user_id = '$U4'")" 1


# ------------------------------------- 5. two purchases, max_per_user = 1 ----

R=double-buy
race "$R" \
  "$(as_user $U7)select public.buy_machine('$U7', '$MACHINE');" \
  "$(as_user $U7)select public.buy_machine('$U7', '$MACHINE');"
check $R "never more than max_per_user (1) active machines" \
  "$(q -c "select count(*) from public.user_machines where user_id = '$U7' and machine_id = '$MACHINE' and status = 'active'")" 1
check $R "the wallet paid for one machine only" "$(q -c "select balance_cents from public.wallets where user_id = '$U7'")" 150000


# ------------------------------------------ 6. two claims of one reward ------

R=double-video-reward
race "$R" \
  "$(as_user $U8)select public.claim_video_reward('$U8', '$VIDEO');" \
  "$(as_user $U8)select public.claim_video_reward('$U8', '$VIDEO');"
check $R "the 50 FCFA reward is paid once" \
  "$(q -c "select count(*) from public.ledger_entries where user_id = '$U8' and entry_type = 'video_reward'")" 1
check $R "the wallet holds one reward" "$(q -c "select balance_cents from public.wallets where user_id = '$U8'")" 5000


# ------------------------------------- 7. two tasks at once, daily_cap = 1 ---

R=task-daily-cap
race "$R" \
  "$(as_user $U9)select public.complete_task('$U9', '$TASK1');" \
  "$(as_user $U9)select public.complete_task('$U9', '$TASK2');"
check $R "exactly one of the two tasks is paid" "$(( (RC_A == 0) + (RC_B == 0) ))" 1
check $R "the other is refused by the daily cap" \
  "$(has "$OUT_A$OUT_B" 'Daily task reward limit reached: 1 per 24 hours.')" yes
check $R "one task_reward ledger entry" \
  "$(q -c "select count(*) from public.ledger_entries where user_id = '$U9' and entry_type = 'task_reward'")" 1
check $R "the wallet holds one reward" "$(q -c "select balance_cents from public.wallets where user_id = '$U9'")" 3000


# --------------------------------------------------------- reconciliation ---

R=reconciliation
mismatches=$(q <<'SQL'
select w.user_id || ': wallet ' || w.balance_cents
       || ', latest balance_after_cents ' || coalesce(last.balance_after_cents::text, 'none')
       || ', ledger sum ' || coalesce(total.amount, 0)
  from public.wallets w
  left join lateral (select le.balance_after_cents from public.ledger_entries le
                      where le.user_id = w.user_id order by le.id desc limit 1) last on true
  left join lateral (select sum(le.amount_cents) as amount from public.ledger_entries le
                      where le.user_id = w.user_id) total on true
 where w.balance_cents is distinct from coalesce(last.balance_after_cents, 0)
    or w.balance_cents is distinct from coalesce(total.amount, 0);
SQL
)
check $R "every wallet equals its latest ledger balance_after_cents and its ledger sum" "${mismatches:-none}" none
check $R "no wallet is negative" "$(q -c "select count(*) from public.wallets where balance_cents < 0")" 0

annotate_flush
rm -rf "$WORK"
if [ "$FAILED" -ne 0 ]; then
  echo "Race tests FAILED"
  exit 1
fi
echo "Race tests passed"
