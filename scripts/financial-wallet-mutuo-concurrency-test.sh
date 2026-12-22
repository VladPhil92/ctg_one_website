#!/usr/bin/env bash
# Parallel retries against the isolated phase 03 candidate. DISPOSABLE database only, after the candidate is applied.
set -euo pipefail
: "${PSQL_URL:?set PSQL_URL to the disposable database}"
export PGOPTIONS='-c search_path=public,extensions'
q() { psql "$PSQL_URL" -X -qAt -v ON_ERROR_STOP=1 -c "$1"; }
U=36000000-0000-0000-0000-000000000001
C=$(printf 'a%.0s' $(seq 64))
q "insert into auth.users(id,email) values ('$U','mutuo-conc@example.test') on conflict do nothing;
   insert into public.profiles(id,email) values ('$U','mutuo-conc@example.test') on conflict do nothing;
   insert into private.verified_identity_people(fingerprint,user_id) values (repeat('6',64),'$U') on conflict do nothing;
   update public.profiles set kyc_status='verified' where id='$U';
   insert into public.wallets(user_id,currency,balance_cents) values ('$U','COP',0) on conflict do nothing;
   insert into public.wallet_accounts_v2(user_id,account_code,account_kind,currency) select '$U','COP_AVAILABLE','user_available','COP'
     where not exists (select 1 from public.wallet_accounts_v2 where user_id='$U' and account_kind='user_available');
   update public.wallet_fund_hold_gate_v2 set enabled=true;
   with e as (insert into public.wallet_journal_entries_v2(subject_user_id,event_type,status,currency,idempotency_key,occurred_at,posted_at,metadata)
       values ('$U','ledger.test_fund','posted','COP','test.fund.mutuo.conc',now(),now(),'{\"authoritative\":true}') returning id)
   insert into public.wallet_journal_postings_v2(entry_id,account_id,amount_cents)
     select e.id,(select id from public.wallet_accounts_v2 where account_code='COP_EXTERNAL_CLEARING'),-20000000 from e
     union all select e.id,(select id from public.wallet_accounts_v2 where user_id='$U' and account_kind='user_available'),20000000 from e;
   update public.wallets set balance_cents=20000000 where user_id='$U';" >/dev/null
call() { psql "$PSQL_URL" -X -qAt -c "set role service_role; select $1" >/dev/null 2>&1 || true; }
for i in 1 2 3 4; do call "sbx_mutuo.request('$U','mutuo-conc-0001',10000000,12,'$C','borrower-conc')" & done; wait
n=$(q "select count(*) from sbx_mutuo.requests where owner_id='$U'")
bal=$(q "select balance_cents from public.wallets where user_id='$U'")
[ "$n" = "1" ] && [ "$bal" = "10000000" ] || { echo "FAIL request n=$n bal=$bal"; exit 1; }
ID=$(q "select id from sbx_mutuo.requests where owner_id='$U'")
call "sbx_mutuo.advance('$U','$ID','submit')"
call "sbx_mutuo.activate('$U','$ID','demo','prog','conc-t-1',10000000,'borrower-conc')"
for i in 1 2 3 4; do call "sbx_mutuo.receive('$U','$ID','demo','prog','conc-r-1','borrower-conc',300000)" & done; wait
n=$(q "select count(*) from sbx_mutuo.receipts where request_id='$ID'")
bal=$(q "select balance_cents from public.wallets where user_id='$U'")
led=$(q "select public._wallet_ledger_balance_cents('$U')")
[ "$n" = "1" ] && [ "$bal" = "10300000" ] && [ "$led" = "10300000" ] || { echo "FAIL receipt n=$n bal=$bal led=$led"; exit 1; }
echo WALLET_MUTUO_CONCURRENCY_OK
