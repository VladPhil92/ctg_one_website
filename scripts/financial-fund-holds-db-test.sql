-- Real-PostgreSQL proof for migration 0188 (wallet fund holds). Disposable database only.
-- Run: psql -v ON_ERROR_STOP=1 -f scripts/financial-fund-holds-db-test.sql  (after all migrations)
\set ON_ERROR_STOP on
begin;
do $g$ begin
  if current_setting('ctg.financial_test_target', true) is distinct from 'local-ephemeral-supabase' then
    raise exception 'FINANCIAL_TEST_TARGET_REQUIRED (set ctg.financial_test_target via PGOPTIONS)';
  end if;
end $g$;

create temp table _t(name text);
create function pg_temp.expect_error(p_sql text, p_code text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm <> p_code then raise exception 'expected %, got %', p_code, sqlerrm; end if;
    return;
  end;
  raise exception 'expected % but statement succeeded: %', p_code, p_sql;
end $$;

create function pg_temp.ledger_bal(u uuid) returns bigint language sql security definer as $$ select public._wallet_ledger_balance_cents(u) $$;
create function pg_temp.pend_bal(a uuid) returns bigint language sql security definer as $$ select public._wallet_fund_hold_pending_balance(a) $$;
grant execute on function pg_temp.ledger_bal(uuid), pg_temp.pend_bal(uuid), pg_temp.expect_error(text,text) to service_role;

-- Fixture: one user with 100,000 COP funded through the canonical ledger.
insert into auth.users(id,email) values ('33000000-0000-0000-0000-000000000001','holds@example.test') on conflict do nothing;
insert into public.profiles(id,email) values ('33000000-0000-0000-0000-000000000001','holds@example.test') on conflict do nothing;
insert into public.wallets(user_id,currency,balance_cents) values ('33000000-0000-0000-0000-000000000001','COP',0) on conflict do nothing;
insert into public.wallet_accounts_v2(user_id,account_code,account_kind,currency)
  select '33000000-0000-0000-0000-000000000001','COP_AVAILABLE','user_available','COP'
  where not exists (select 1 from public.wallet_accounts_v2 where user_id='33000000-0000-0000-0000-000000000001' and account_kind='user_available');
do $f$
declare u uuid:='33000000-0000-0000-0000-000000000001'; e uuid:=gen_random_uuid(); a uuid; c uuid;
begin
  select id into a from public.wallet_accounts_v2 where user_id=u and account_kind='user_available';
  select id into c from public.wallet_accounts_v2 where account_code='COP_EXTERNAL_CLEARING';
  insert into public.wallet_journal_entries_v2(id,subject_user_id,event_type,status,currency,idempotency_key,occurred_at,posted_at,metadata)
    values(e,u,'ledger.test_fund','posted','COP','test.fund.holds.0188',now(),now(),'{"authoritative":true}');
  insert into public.wallet_journal_postings_v2(entry_id,account_id,amount_cents) values(e,c,-10000000),(e,a,10000000);
  update public.wallets set balance_cents=10000000 where user_id=u;
end $f$;

set local role service_role;
-- Gate is OFF by default: nothing can be reserved.
select pg_temp.expect_error($$select public.reserve_wallet_funds_server('33000000-0000-0000-0000-000000000001','card','key-gate-off-1',1000,now()+interval '1 hour')$$,'HOLD_DISABLED');
reset role;
update public.wallet_fund_hold_gate_v2 set enabled=true;   -- test-only; migration never does this
set local role service_role;

select pg_temp.expect_error($$select public.reserve_wallet_funds_server('33000000-0000-0000-0000-000000000001','card','short',1000,now()+interval '1 hour')$$,'HOLD_INVALID');
select pg_temp.expect_error($$select public.reserve_wallet_funds_server('33000000-0000-0000-0000-000000000001','card','key-too-much-1',99999999999,now()+interval '1 hour')$$,'HOLD_INSUFFICIENT');
select pg_temp.expect_error($$select public.reserve_wallet_funds_server('33000000-0000-0000-0000-000000000001','card','key-past-0001',1000,now()-interval '1 hour')$$,'HOLD_EXPIRED');

-- Reserve + replay + conflict.
create temp table r as select public.reserve_wallet_funds_server('33000000-0000-0000-0000-000000000001','card','key-hold-0001',4000000,now()+interval '1 hour') j;
do $$ begin
  if (select (j->>'idempotentReplay')::boolean from r) then raise exception 'first call must not be replay'; end if;
  if (select balance_cents from public.wallets where user_id='33000000-0000-0000-0000-000000000001') <> 6000000 then raise exception 'cache not reduced'; end if;
  if pg_temp.ledger_bal('33000000-0000-0000-0000-000000000001') <> 6000000 then raise exception 'ledger not reduced'; end if;
end $$;
do $$ declare j jsonb; begin
  j:=public.reserve_wallet_funds_server('33000000-0000-0000-0000-000000000001','card','key-hold-0001',4000000,(select expires_at from public.wallet_fund_holds_v2 where request_key='key-hold-0001'));
  if not (j->>'idempotentReplay')::boolean then raise exception 'replay expected'; end if;
  if (select count(*) from public.wallet_fund_holds_v2 where request_key='key-hold-0001')<>1 then raise exception 'duplicate hold'; end if;
end $$;
select pg_temp.expect_error($$select public.reserve_wallet_funds_server('33000000-0000-0000-0000-000000000001','card','key-hold-0001',4000001,now()+interval '1 hour')$$,'HOLD_REPLAY_CONFLICT');
-- Second hold would exceed what is left unreserved (only 6,000,000 available; ask 6,000,001).
select pg_temp.expect_error($$select public.reserve_wallet_funds_server('33000000-0000-0000-0000-000000000001','cop_transfer','key-hold-0002',6000001,now()+interval '1 hour')$$,'HOLD_INSUFFICIENT');

-- Lifecycle: cancel before submit releases; capture needs submit + evidence; terminal is final.
do $$ declare hid uuid:=(select id from public.wallet_fund_holds_v2 where request_key='key-hold-0001'); begin
  perform pg_temp.expect_error(format($q$select public.transition_wallet_fund_hold_server('33000000-0000-0000-0000-000000000001','%s','capture','p','prog','ev-1')$q$,hid),'HOLD_CAPTURE_INVALID');
  perform pg_temp.expect_error(format($q$select public.transition_wallet_fund_hold_server('33000000-0000-0000-0000-000000000001','%s','expire')$q$,hid),'HOLD_EXPIRY_INVALID');
  perform public.transition_wallet_fund_hold_server('33000000-0000-0000-0000-000000000001',hid,'submit');
  perform pg_temp.expect_error(format($q$select public.transition_wallet_fund_hold_server('33000000-0000-0000-0000-000000000001','%s','cancel')$q$,hid),'HOLD_CANCEL_EVIDENCE_INVALID');
  perform public.transition_wallet_fund_hold_server('33000000-0000-0000-0000-000000000001',hid,'capture','demo','prog','event-0001');
  if (select balance_cents from public.wallets where user_id='33000000-0000-0000-0000-000000000001') <> 6000000 then raise exception 'capture must not return funds'; end if;
  if pg_temp.pend_bal((select pending_account_id from public.wallet_fund_holds_v2 where id=hid)) <> 0 then raise exception 'pending not drained'; end if;
  if (select (public.transition_wallet_fund_hold_server('33000000-0000-0000-0000-000000000001',hid,'capture','demo','prog','event-0001')->>'idempotentReplay')::boolean) is not true then raise exception 'capture replay'; end if;
  perform pg_temp.expect_error(format($q$select public.transition_wallet_fund_hold_server('33000000-0000-0000-0000-000000000001','%s','capture','demo','prog','event-0002')$q$,hid),'HOLD_REPLAY_CONFLICT');
  perform pg_temp.expect_error(format($q$select public.transition_wallet_fund_hold_server('33000000-0000-0000-0000-000000000001','%s','cancel')$q$,hid),'HOLD_TERMINAL');
end $$;

-- Cancel path returns funds.
do $$ declare j jsonb; hid uuid; begin
  j:=public.reserve_wallet_funds_server('33000000-0000-0000-0000-000000000001','mutuo','key-hold-0003',1000000,now()+interval '1 hour');
  hid:=(j->>'holdId')::uuid;
  if (select balance_cents from public.wallets where user_id='33000000-0000-0000-0000-000000000001') <> 5000000 then raise exception 'reserve 3'; end if;
  perform public.transition_wallet_fund_hold_server('33000000-0000-0000-0000-000000000001',hid,'cancel');
  if (select balance_cents from public.wallets where user_id='33000000-0000-0000-0000-000000000001') <> 6000000 then raise exception 'cancel must release'; end if;
  if pg_temp.ledger_bal('33000000-0000-0000-0000-000000000001') <> 6000000 then raise exception 'ledger after cancel'; end if;
end $$;

-- Expiry: reserve then age the hold past expiry (table owner, as a migration/ops repair would), expire releases.
reset role;
do $$ declare hid uuid; begin
  set local role service_role;
  hid:=(public.reserve_wallet_funds_server('33000000-0000-0000-0000-000000000001','card','key-hold-0004',500000,now()+interval '1 hour')->>'holdId')::uuid;
  reset role;
  alter table public.wallet_fund_holds_v2 disable trigger wallet_fund_holds_v2_guard;
  update public.wallet_fund_holds_v2 set expires_at=now()-interval '1 minute' where id=hid;
  alter table public.wallet_fund_holds_v2 enable trigger wallet_fund_holds_v2_guard;
  set local role service_role;
  perform public.transition_wallet_fund_hold_server('33000000-0000-0000-0000-000000000001',hid,'expire');
  if (select balance_cents from public.wallets where user_id='33000000-0000-0000-0000-000000000001') <> 6000000 then raise exception 'expire must release'; end if;
end $$;
reset role;

-- Ledger and cache reconcile; every hold entry balanced; no negative pending.
do $$ begin
  if (select count(*) from (select entry_id from public.wallet_journal_postings_v2 group by entry_id having sum(amount_cents)<>0) x)<>0 then raise exception 'unbalanced entry'; end if;
  if (select min(pg_temp.pend_bal(pending_account_id)) from public.wallet_fund_holds_v2) < 0 then raise exception 'negative pending'; end if;
  if (select balance_cents from public.wallets where user_id='33000000-0000-0000-0000-000000000001') <> pg_temp.ledger_bal('33000000-0000-0000-0000-000000000001') then raise exception 'cache drift'; end if;
end $$;

-- Immutability and privilege boundary.
select pg_temp.expect_error($$update public.wallet_fund_holds_v2 set amount_cents=1$$,'WALLET_FUND_HOLD_IMMUTABLE');
select pg_temp.expect_error($$delete from public.wallet_fund_holds_v2$$,'WALLET_FUND_HOLD_IMMUTABLE');
select pg_temp.expect_error($$update public.wallet_fund_hold_events_v2 set evidence='x'$$,'WALLET_FUND_HOLD_IMMUTABLE');
do $$ declare r text; begin
  foreach r in array array['anon','authenticated','service_role'] loop
    if has_function_privilege(r,'public._wallet_fund_hold_post(uuid,uuid,text,uuid,uuid,bigint)','execute') then raise exception 'helper exposed to %',r; end if;
    if has_table_privilege(r,'public.wallet_fund_holds_v2','insert,update,delete') then raise exception 'write grant to %',r; end if;
    if has_table_privilege(r,'public.wallet_fund_hold_events_v2','insert,update,delete') then raise exception 'event write grant to %',r; end if;
  end loop;
  foreach r in array array['anon','authenticated'] loop
    if has_function_privilege(r,'public.reserve_wallet_funds_server(uuid,text,text,bigint,timestamptz)','execute')
       or has_function_privilege(r,'public.transition_wallet_fund_hold_server(uuid,uuid,text,text,text,text)','execute') then raise exception 'rpc exposed to %',r; end if;
  end loop;
  if has_table_privilege('service_role','public.wallet_fund_hold_gate_v2','select,update') or has_table_privilege('authenticated','public.wallet_fund_hold_gate_v2','select') then raise exception 'gate exposed'; end if;
  if not has_function_privilege('service_role','public.reserve_wallet_funds_server(uuid,text,text,bigint,timestamptz)','execute') then raise exception 'service_role must execute'; end if;
end $$;
rollback;
select 'FUND_HOLDS_DB_TEST_OK' as result;
