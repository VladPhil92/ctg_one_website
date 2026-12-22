-- Behavior proof for the isolated phase 03 candidate. Disposable database only; run after the candidate.
\set ON_ERROR_STOP on
begin;
create function pg_temp.expect_error(p_sql text, p_code text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm <> p_code then raise exception 'expected %, got %', p_code, sqlerrm; end if;
    return;
  end;
  raise exception 'expected % but statement succeeded: %', p_code, p_sql;
end $$;
create function pg_temp.check(p boolean, p_what text) returns void language plpgsql as $$
begin if p is not true then raise exception 'FAILED: %', p_what; end if; end $$;
create function pg_temp.bal() returns bigint language sql as $$
  select case when w.balance_cents = public._wallet_ledger_balance_cents(w.user_id) then w.balance_cents end
  from public.wallets w where w.user_id = '35000000-0000-0000-0000-000000000001' $$;

-- Fixture: verified user with 500,000 COP funded through the canonical ledger.
insert into auth.users(id,email) values ('35000000-0000-0000-0000-000000000001','mutuo@example.test') on conflict do nothing;
insert into public.profiles(id,email) values ('35000000-0000-0000-0000-000000000001','mutuo@example.test') on conflict do nothing;
-- Synthetic identity binding required by 0165; rolled back with this test.
insert into private.verified_identity_people(fingerprint,user_id)
  values (repeat('5',64),'35000000-0000-0000-0000-000000000001') on conflict do nothing;
update public.profiles set kyc_status='verified' where id='35000000-0000-0000-0000-000000000001';
insert into public.wallets(user_id,currency,balance_cents) values ('35000000-0000-0000-0000-000000000001','COP',0) on conflict do nothing;
insert into public.wallet_accounts_v2(user_id,account_code,account_kind,currency)
  select '35000000-0000-0000-0000-000000000001','COP_AVAILABLE','user_available','COP'
  where not exists (select 1 from public.wallet_accounts_v2 where user_id='35000000-0000-0000-0000-000000000001' and account_kind='user_available');
with e as (insert into public.wallet_journal_entries_v2(subject_user_id,event_type,status,currency,idempotency_key,occurred_at,posted_at,metadata)
    values ('35000000-0000-0000-0000-000000000001','ledger.test_fund','posted','COP','test.fund.mutuo.phase03',now(),now(),'{"authoritative":true}') returning id)
insert into public.wallet_journal_postings_v2(entry_id,account_id,amount_cents)
  select e.id,(select id from public.wallet_accounts_v2 where account_code='COP_EXTERNAL_CLEARING'),-50000000 from e
  union all select e.id,(select id from public.wallet_accounts_v2 where user_id='35000000-0000-0000-0000-000000000001' and account_kind='user_available'),50000000 from e;
update public.wallets set balance_cents=50000000 where user_id='35000000-0000-0000-0000-000000000001';

do $$
declare
  u uuid := '35000000-0000-0000-0000-000000000001'; c text := repeat('a', 64); id1 uuid; id2 uuid; j jsonb; n bigint;
  req text := $q$select sbx_mutuo.request('35000000-0000-0000-0000-000000000001','%s',%s,12,repeat('a',64),'borrower-test')$q$;
begin
  -- The hold registry gate stays closed unless a test opens it.
  update public.wallet_fund_hold_gate_v2 set enabled = false; -- an earlier CI step may have left it open
  perform pg_temp.expect_error(format(req,'mutuo-key-0001',10000000),'HOLD_DISABLED');
  update public.wallet_fund_hold_gate_v2 set enabled = true;
  perform pg_temp.expect_error(format(req,'mutuo-key-0001',60000000),'HOLD_INSUFFICIENT');

  id1 := (sbx_mutuo.request(u,'mutuo-key-0001',10000000,12,c,'borrower-test')->>'id')::uuid;
  perform pg_temp.check(pg_temp.bal() = 40000000, 'reserve');
  perform pg_temp.check((sbx_mutuo.request(u,'mutuo-key-0001',10000000,12,c,'borrower-test')->>'idempotentReplay')::boolean, 'request replay');
  perform pg_temp.expect_error(format(req,'mutuo-key-0001',10000100),'MUTUO_REPLAY_CONFLICT');

  -- Cancel before transfer releases the money; a cancelled request cannot be activated.
  id2 := (sbx_mutuo.request(u,'mutuo-key-0002',10000000,24,c,'borrower-test')->>'id')::uuid;
  perform sbx_mutuo.advance(u,id2,'cancel');
  perform pg_temp.check(pg_temp.bal() = 40000000, 'cancel releases');
  perform pg_temp.expect_error(format($q$select sbx_mutuo.activate('%s','%s','demo','prog','t-0',10000000,'borrower-test')$q$,u,id2),'MUTUO_STATE_INVALID');

  -- Transfer in flight: no plain cancel; only verified failure releases.
  id2 := (sbx_mutuo.request(u,'mutuo-key-0003',10000000,12,c,'borrower-test')->>'id')::uuid;
  perform sbx_mutuo.advance(u,id2,'submit');
  perform pg_temp.expect_error(format($q$select sbx_mutuo.advance('%s','%s','cancel')$q$,u,id2),'MUTUO_STATE_INVALID');
  perform sbx_mutuo.transfer_failed(u,id2,'demo','prog','fail-0001');
  perform pg_temp.check(pg_temp.bal() = 40000000, 'failed transfer releases');

  -- Activation needs submit, exact amount and named borrower.
  perform pg_temp.expect_error(format($q$select sbx_mutuo.activate('%s','%s','demo','prog','t-1',10000000,'borrower-test')$q$,u,id1),'MUTUO_STATE_INVALID');
  perform sbx_mutuo.advance(u,id1,'submit');
  perform pg_temp.expect_error(format($q$select sbx_mutuo.activate('%s','%s','demo','prog','t-1',9999900,'borrower-test')$q$,u,id1),'MUTUO_AMOUNT_MISMATCH');
  perform pg_temp.expect_error(format($q$select sbx_mutuo.activate('%s','%s','demo','prog','t-1',10000000,'someone-else')$q$,u,id1),'MUTUO_BENEFICIARY_MISMATCH');
  perform sbx_mutuo.activate(u,id1,'demo','prog','t-1',10000000,'borrower-test');
  perform pg_temp.check((sbx_mutuo.activate(u,id1,'demo','prog','t-1',10000000,'borrower-test')->>'idempotentReplay')::boolean, 'activate replay');
  perform pg_temp.check(pg_temp.bal() = 40000000, 'activation moves no wallet money');
  -- 100,000 COP, 12 months at 3%: nine of 3,000 interest; then principal 33,333 / 33,333 / 33,334.
  perform pg_temp.check((select count(*) = 12 and sum(principal_cents) = 10000000 and sum(interest_cents) = 3300000
                         from sbx_mutuo.installments where request_id = id1), 'schedule totals');

  -- Receipts: partial money is not credited until a whole installment is covered.
  perform pg_temp.expect_error(format($q$select sbx_mutuo.receive('%s','%s','demo','prog','r-0','someone-else',300000)$q$,u,id1),'MUTUO_PAYER_MISMATCH');
  j := sbx_mutuo.receive(u,id1,'demo','prog','r-1','borrower-test',200000);
  perform pg_temp.check((j->>'creditedCents')::bigint = 0 and pg_temp.bal() = 40000000, 'partial not credited');
  j := sbx_mutuo.receive(u,id1,'demo','prog','r-2','borrower-test',500000);
  perform pg_temp.check((j->>'creditedCents')::bigint = 600000 and (j->>'unallocatedCents')::bigint = 100000 and pg_temp.bal() = 40600000, 'two installments');
  perform pg_temp.check((sbx_mutuo.receive(u,id1,'demo','prog','r-2','borrower-test',500000)->>'idempotentReplay')::boolean, 'receipt replay');
  perform pg_temp.check(pg_temp.bal() = 40600000, 'replay credits nothing');
  perform pg_temp.expect_error(format($q$select sbx_mutuo.receive('%s','%s','demo','prog','r-2','borrower-test',500100)$q$,u,id1),'MUTUO_REPLAY_CONFLICT');
  perform pg_temp.expect_error(format($q$select sbx_mutuo.receive('%s','%s','demo','prog','r-3','borrower-test',99999999)$q$,u,id1),'MUTUO_RECEIPT_EXCEEDS_SCHEDULE');
  n := 13300000 - 700000;
  perform sbx_mutuo.receive(u,id1,'demo','prog','r-4','borrower-test',n);
  perform pg_temp.check(pg_temp.bal() = 53300000, 'fully repaid');
  perform pg_temp.check((select state = 'completed' from sbx_mutuo.requests where id = id1), 'completed');

  perform pg_temp.check(not exists (select 1 from public.wallet_journal_postings_v2 group by entry_id having sum(amount_cents) <> 0), 'balanced');
  perform pg_temp.check(not has_schema_privilege('authenticated','sbx_mutuo','usage') and not has_schema_privilege('anon','sbx_mutuo','usage'), 'no client access');
end $$;
rollback;
select 'WALLET_MUTUO_CANDIDATE_OK' as result;
