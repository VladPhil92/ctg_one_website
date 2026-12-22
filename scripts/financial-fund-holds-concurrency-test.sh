#!/usr/bin/env bash
# Concurrency proof for 0188 on a DISPOSABLE migrated database: two competing reservations must never overspend,
# and two identical same-key retries must produce exactly one hold. Usage: PSQL_URL=... bash this-script
set -euo pipefail
: "${PSQL_URL:?set PSQL_URL to the disposable database}"
export PGOPTIONS='-c search_path=public,extensions'
q() { psql "$PSQL_URL" -X -qAt -v ON_ERROR_STOP=1 -c "$1"; }
U=34000000-0000-0000-0000-000000000001
q "insert into auth.users(id,email) values ('$U','conc@example.test') on conflict do nothing;
   insert into public.profiles(id,email) values ('$U','conc@example.test') on conflict do nothing;
   insert into public.wallets(user_id,currency,balance_cents) values ('$U','COP',0) on conflict do nothing;
   insert into public.wallet_accounts_v2(user_id,account_code,account_kind,currency) select '$U','COP_AVAILABLE','user_available','COP'
     where not exists (select 1 from public.wallet_accounts_v2 where user_id='$U' and account_kind='user_available');
   update public.wallet_fund_hold_gate_v2 set enabled=true;
   with e as (insert into public.wallet_journal_entries_v2(subject_user_id,event_type,status,currency,idempotency_key,occurred_at,posted_at,metadata)
       values ('$U','ledger.test_fund','posted','COP','test.fund.conc.0188',now(),now(),'{\"authoritative\":true}') returning id)
   insert into public.wallet_journal_postings_v2(entry_id,account_id,amount_cents)
     select e.id,(select id from public.wallet_accounts_v2 where account_code='COP_EXTERNAL_CLEARING'),-1000000 from e
     union all select e.id,(select id from public.wallet_accounts_v2 where user_id='$U' and account_kind='user_available'),1000000 from e;
   update public.wallets set balance_cents=1000000 where user_id='$U';" >/dev/null
call() { psql "$PSQL_URL" -X -qAt -c "set role service_role; select public.reserve_wallet_funds_server('$U','$1','$2',$3,now()+interval '1 hour')" 2>&1 || true; }
# Competing: 600,000 each from different rails on 1,000,000 -> exactly one wins.
call card conc-key-a-0001 600000 >/dev/null & call mutuo conc-key-b-0001 600000 >/dev/null & wait
held=$(q "select count(*) from public.wallet_fund_holds_v2 where owner_id='$U'")
bal=$(q "select balance_cents from public.wallets where user_id='$U'")
[ "$held" = "1" ] && [ "$bal" = "400000" ] || { echo "FAIL held=$held bal=$bal"; exit 1; }
# Identical retries in parallel -> still one hold, one journal entry.
for i in 1 2 3 4; do call cop_transfer conc-key-c-0001 100000 >/dev/null & done; wait
n=$(q "select count(*) from public.wallet_fund_holds_v2 where owner_id='$U' and request_key='conc-key-c-0001'")
j=$(q "select count(*) from public.wallet_journal_entries_v2 where idempotency_key like 'fund.hold:%:reserve' and subject_user_id='$U'")
bal=$(q "select balance_cents from public.wallets where user_id='$U'")
led=$(q "select public._wallet_ledger_balance_cents('$U')")
[ "$n" = "1" ] && [ "$j" = "2" ] && [ "$bal" = "300000" ] && [ "$led" = "300000" ] || { echo "FAIL n=$n j=$j bal=$bal led=$led"; exit 1; }
echo FUND_HOLDS_CONCURRENCY_OK
