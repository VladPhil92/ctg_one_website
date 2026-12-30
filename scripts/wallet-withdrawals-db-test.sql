-- Real-PostgreSQL proof for migration 0207 (Saldo CTG withdrawals). Disposable database only, after all migrations.
-- Everything is rolled back. Money must move only through the canonical ledger and the fund-hold registry.
\set ON_ERROR_STOP on
begin;
do $g$ begin
  if current_setting('ctg.financial_test_target', true) is distinct from 'local-ephemeral-supabase' then
    raise exception 'FINANCIAL_TEST_TARGET_REQUIRED (set ctg.financial_test_target via PGOPTIONS)';
  end if;
end $g$;

create function pg_temp.expect_error(p_sql text, p_code text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm <> p_code then raise exception 'expected %, got %', p_code, sqlerrm; end if;
    return;
  end;
  raise exception 'expected % but statement succeeded: %', p_code, p_sql;
end $$;
create function pg_temp.expect_sqlstate(p_sql text, p_state text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlstate <> p_state then raise exception 'expected sqlstate %, got % (%)', p_state, sqlstate, sqlerrm; end if;
    return;
  end;
  raise exception 'expected sqlstate % but statement succeeded: %', p_state, p_sql;
end $$;
create function pg_temp.expect(p_got text, p_want text, p_what text) returns void language plpgsql as $$
begin if p_got is distinct from p_want then raise exception 'FAILED %: expected %, got %', p_what, p_want, p_got; end if; end $$;
create function pg_temp.ledger_bal(u uuid) returns bigint language sql security definer as $$ select public._wallet_ledger_balance_cents(u) $$;
create function pg_temp.cache_bal(u uuid) returns bigint language sql security definer as $$ select balance_cents from public.wallets where user_id=u $$;
create function pg_temp.status_of(p_req text) returns text language sql security definer as $$ select status from public.wallet_withdrawal_requests where id = p_req::uuid $$;
grant execute on function pg_temp.expect_error(text,text), pg_temp.expect_sqlstate(text,text), pg_temp.expect(text,text,text),
  pg_temp.ledger_bal(uuid), pg_temp.cache_bal(uuid), pg_temp.status_of(text) to service_role;

-- Fixture: holder U (KYC verified, 20,000,000 COP in the canonical ledger), SUPER_ADMIN OP, FINANCE_ADMIN OP2.
insert into auth.users(id,email) values
  ('34000000-0000-0000-0000-000000000001','wd-user@example.test'),
  ('34000000-0000-0000-0000-000000000002','wd-op@example.test'),
  ('34000000-0000-0000-0000-000000000003','wd-op2@example.test') on conflict do nothing;
insert into public.profiles(id,email) values
  ('34000000-0000-0000-0000-000000000001','wd-user@example.test'),
  ('34000000-0000-0000-0000-000000000002','wd-op@example.test'),
  ('34000000-0000-0000-0000-000000000003','wd-op2@example.test') on conflict do nothing;
insert into private.verified_identity_people(fingerprint, user_id) values (lpad(to_hex(3401), 64, '0'), '34000000-0000-0000-0000-000000000001');
update public.profiles set kyc_status = 'verified' where id = '34000000-0000-0000-0000-000000000001';
update public.profiles set role = 'admin' where id = '34000000-0000-0000-0000-000000000002';
insert into private.ctg_superadmin_owner(singleton, user_id) values (true, '34000000-0000-0000-0000-000000000002') on conflict do nothing;
insert into public.investment_participant_profiles(user_id, investment_role) values
  ('34000000-0000-0000-0000-000000000002','SUPER_ADMIN'),('34000000-0000-0000-0000-000000000003','FINANCE_ADMIN')
  on conflict (user_id) do update set investment_role = excluded.investment_role;
insert into public.wallets(user_id,currency,balance_cents) values ('34000000-0000-0000-0000-000000000001','COP',0) on conflict do nothing;
insert into public.wallet_accounts_v2(user_id,account_code,account_kind,currency)
  select '34000000-0000-0000-0000-000000000001','COP_AVAILABLE','user_available','COP'
  where not exists (select 1 from public.wallet_accounts_v2 where user_id='34000000-0000-0000-0000-000000000001' and account_kind='user_available');
do $f$
declare u uuid:='34000000-0000-0000-0000-000000000001'; e uuid:=gen_random_uuid(); a uuid; c uuid;
begin
  select id into a from public.wallet_accounts_v2 where user_id=u and account_kind='user_available';
  select id into c from public.wallet_accounts_v2 where account_code='COP_EXTERNAL_CLEARING';
  insert into public.wallet_journal_entries_v2(id,subject_user_id,event_type,status,currency,idempotency_key,occurred_at,posted_at,metadata)
    values(e,u,'ledger.test_fund','posted','COP','test.fund.withdrawals.0207',now(),now(),'{"authoritative":true}');
  insert into public.wallet_journal_postings_v2(entry_id,account_id,amount_cents) values(e,c,-2000000000),(e,a,2000000000);
  update public.wallets set balance_cents=2000000000 where user_id=u;
end $f$;

-- Privileges: no API role but service_role may call anything new.
do $p$
declare f text;
begin
  foreach f in array array[
    'set_wallet_withdrawal_gate_server(uuid,boolean,boolean,text)', 'set_wallet_payout_destination_server(uuid,text,text)',
    'verify_reviewed_wallet_payout_destination_server(uuid,uuid,text,text)', 'request_wallet_withdrawal_server(uuid,bigint,text)',
    'get_wallet_withdrawal_status_server()', 'list_pending_wallet_payout_destinations_server(integer)',
    'verify_reviewed_payout_destination_server(uuid,uuid,text,text)', 'list_pending_payout_destinations_server(integer)',
    'cancel_wallet_withdrawal_server(uuid,uuid)', 'review_wallet_withdrawal_server(uuid,uuid,boolean,text)',
    'confirm_wallet_withdrawal_server(uuid,uuid,text,timestamptz)', 'fail_wallet_withdrawal_server(uuid,uuid,text)',
    'expire_wallet_withdrawals_server(integer)', 'get_wallet_withdrawal_reconciliation_server()'] loop
    if has_function_privilege('anon', 'public.' || f, 'EXECUTE') or has_function_privilege('authenticated', 'public.' || f, 'EXECUTE') then
      raise exception 'browser role can execute %', f;
    end if;
    if not has_function_privilege('service_role', 'public.' || f, 'EXECUTE') then raise exception 'service_role cannot execute %', f; end if;
  end loop;
  if has_table_privilege('authenticated', 'public.wallet_withdrawal_events', 'SELECT')
     or has_table_privilege('authenticated', 'public.wallet_withdrawal_gate', 'SELECT')
     or has_table_privilege('authenticated', 'public.wallet_withdrawal_requests', 'INSERT')
     or has_table_privilege('service_role', 'public.wallet_withdrawal_requests', 'INSERT') then
    raise exception 'table privileges too wide';
  end if;
end $p$;

set local role service_role;

-- Everything is off by default.
select pg_temp.expect_error($$select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',10000000,'wd-key-off-01')$$,'WITHDRAWAL_DISABLED');
-- Only a SUPER_ADMIN may change the gate, with a reason.
select pg_temp.expect_error($$select public.set_wallet_withdrawal_gate_server('34000000-0000-0000-0000-000000000003',true,false,'abrir retiros del wallet')$$,'WITHDRAWAL_ACTOR_FORBIDDEN');
select pg_temp.expect_error($$select public.set_wallet_withdrawal_gate_server('34000000-0000-0000-0000-000000000002',true,false,'corto')$$,'WITHDRAWAL_REASON_REQUIRED');
select public.set_wallet_withdrawal_gate_server('34000000-0000-0000-0000-000000000002',true,false,'prueba de base de datos');
-- Gate on, policy still off: still closed.
select pg_temp.expect_error($$select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',10000000,'wd-key-off-02')$$,'WITHDRAWAL_POLICY_NOT_ENFORCED');
select public.set_withdrawal_policy_server('34000000-0000-0000-0000-000000000002',
  '{"enforced":true,"min_amount_cents":5000000,"max_per_request_cents":500000000,"max_per_24h_cents":800000000,"max_per_30d_cents":3000000000,"destination_cooldown_hours":48,"request_expiry_days":7}'::jsonb,
  'prueba de base de datos');
-- Hold registry gate still off: nothing can be reserved.
select pg_temp.expect_error($$select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',10000000,'wd-key-off-03')$$,'WITHDRAWAL_DESTINATION_REQUIRED');
reset role;
update public.wallet_fund_hold_gate_v2 set enabled = true;   -- test-only; the migration never does this
set local role service_role;

-- Destination: required, then unverified, then cooling down, then usable.
select pg_temp.expect_error($$select public.set_wallet_payout_destination_server('34000000-0000-0000-0000-000000000001','Banco 1234567890','fingerprint-aaaa')$$,'payout destination must contain at least three masking characters');
select public.set_wallet_payout_destination_server('34000000-0000-0000-0000-000000000001','Bancolombia ****1234','fingerprint-aaaa');
select pg_temp.expect_error($$select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',10000000,'wd-key-unver-1')$$,'WITHDRAWAL_DESTINATION_UNVERIFIED');
select pg_temp.expect_error($$select public.verify_reviewed_wallet_payout_destination_server('34000000-0000-0000-0000-000000000001','34000000-0000-0000-0000-000000000001','fingerprint-aaaa','certificacion bancaria revisada')$$,'WITHDRAWAL_ACTOR_FORBIDDEN');
select pg_temp.expect_error($$select public.verify_reviewed_wallet_payout_destination_server('34000000-0000-0000-0000-000000000002','34000000-0000-0000-0000-000000000001','fingerprint-aaaa','corto')$$,'WITHDRAWAL_REASON_REQUIRED');
-- A review is bound to the destination the operator saw: a changed destination is refused, and the pending queue lists it.
select pg_temp.expect_error($$select public.verify_reviewed_wallet_payout_destination_server('34000000-0000-0000-0000-000000000002','34000000-0000-0000-0000-000000000001','fingerprint-zzzz','certificacion bancaria revisada')$$,'WITHDRAWAL_DESTINATION_CHANGED');
select pg_temp.expect((select count(*) from public.list_pending_wallet_payout_destinations_server(200) where user_id = '34000000-0000-0000-0000-000000000001'::uuid)::text, '1', 'unverified destination is in the pending queue');
select pg_temp.expect((select destination_fingerprint from public.list_pending_wallet_payout_destinations_server(200) where user_id = '34000000-0000-0000-0000-000000000001'::uuid), 'fingerprint-aaaa', 'queue carries the fingerprint to review');
select pg_temp.expect_error($$select public.list_pending_wallet_payout_destinations_server(0)$$,'WITHDRAWAL_INVALID');
select pg_temp.expect_error($$select public.verify_reviewed_wallet_payout_destination_server('34000000-0000-0000-0000-000000000002','34000000-0000-0000-0000-000000000001','  ','certificacion bancaria revisada')$$,'WITHDRAWAL_INVALID');
select public.verify_reviewed_wallet_payout_destination_server('34000000-0000-0000-0000-000000000002','34000000-0000-0000-0000-000000000001','fingerprint-aaaa','certificacion bancaria revisada');
select pg_temp.expect((select count(*) from public.list_pending_wallet_payout_destinations_server(200) where user_id = '34000000-0000-0000-0000-000000000001'::uuid)::text, '0', 'verified destination leaves the pending queue');

select pg_temp.expect_error($$select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',10000000,'wd-key-cool-01')$$,'WITHDRAWAL_DESTINATION_COOLDOWN');
-- Changing the destination later invalidates the verification.
select public.set_wallet_payout_destination_server('34000000-0000-0000-0000-000000000001','Bancolombia ****9999','fingerprint-bbbb');
select pg_temp.expect_error($$select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',10000000,'wd-key-unver-2')$$,'WITHDRAWAL_DESTINATION_UNVERIFIED');
select public.verify_reviewed_wallet_payout_destination_server('34000000-0000-0000-0000-000000000003','34000000-0000-0000-0000-000000000001','fingerprint-bbbb','certificacion bancaria nueva');
reset role;
update public.wallet_payout_destinations set changed_at = now() - interval '3 days' where user_id = '34000000-0000-0000-0000-000000000001';
set local role service_role;

-- KYC and limits.
reset role; update public.profiles set kyc_status = 'pending' where id = '34000000-0000-0000-0000-000000000001'; set local role service_role;
select pg_temp.expect_error($$select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',10000000,'wd-key-kyc-001')$$,'WITHDRAWAL_KYC_REQUIRED');
reset role; update public.profiles set kyc_status = 'verified' where id = '34000000-0000-0000-0000-000000000001'; set local role service_role;
select pg_temp.expect_error($$select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',1000,'wd-key-min-0001')$$,'WITHDRAWAL_BELOW_MINIMUM');
select pg_temp.expect_error($$select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',600000000,'wd-key-max-0001')$$,'WITHDRAWAL_ABOVE_REQUEST_LIMIT');
select pg_temp.expect_error($$select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',-5,'wd-key-neg-0001')$$,'WITHDRAWAL_INVALID');
select pg_temp.expect_error($$select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',400000000,'short')$$,'WITHDRAWAL_INVALID');

-- Request r1 (400M) and r2 (300M): funds reserved in ledger and cache, replay is idempotent, conflict is refused.
-- Other triggers (e.g. verification side effects) may touch the cache row; this test is about holds, so realign it with the ledger.
reset role; update public.wallets set balance_cents = public._wallet_ledger_balance_cents('34000000-0000-0000-0000-000000000001') where user_id = '34000000-0000-0000-0000-000000000001'; set local role service_role;
-- Verification may post side-effect credits; every later balance check is relative to this baseline (nominal fixture 2,000,000,000).
create temp table base as select pg_temp.ledger_bal('34000000-0000-0000-0000-000000000001') b;
grant select on base to service_role;
create function pg_temp.want(d bigint) returns text language sql security definer as $$ select (b + d)::text from pg_temp.base $$;
grant execute on function pg_temp.want(bigint) to service_role;
select pg_temp.expect(pg_temp.ledger_bal('34000000-0000-0000-0000-000000000001')::text, pg_temp.cache_bal('34000000-0000-0000-0000-000000000001')::text, 'fixture ledger equals cache before first request');
-- Separate statements: a STABLE ledger read inside one statement would not see the first reservation's postings.
create temp table r(r1 text, r2 text);
insert into r(r1) select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',400000000,'wd-key-0001-aa')->>'requestId';
update r set r2 = public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',300000000,'wd-key-0002-aa')->>'requestId';
grant select on r to service_role;
select pg_temp.expect(pg_temp.ledger_bal('34000000-0000-0000-0000-000000000001')::text, pg_temp.want(-700000000), 'ledger reduced by both reservations');
select pg_temp.expect(pg_temp.cache_bal('34000000-0000-0000-0000-000000000001')::text, pg_temp.want(-700000000), 'cache equals ledger');
select pg_temp.expect((public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',400000000,'wd-key-0001-aa')->>'idempotentReplay'), 'true', 'replay');
select pg_temp.expect_error($$select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',410000000,'wd-key-0001-aa')$$,'WITHDRAWAL_REPLAY_CONFLICT');
-- 24 h window: 400 + 300 + 200 > 800.
select pg_temp.expect_error($$select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',200000000,'wd-key-0003-aa')$$,'WITHDRAWAL_ABOVE_24H_LIMIT');

-- Holder cancels r2 (only while REQUESTED): funds come back.
select public.cancel_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001', (select r2::uuid from r));
select pg_temp.expect(pg_temp.status_of((select r2 from r)), 'CANCELLED', 'r2 cancelled');
select pg_temp.expect(pg_temp.ledger_bal('34000000-0000-0000-0000-000000000001')::text, pg_temp.want(-400000000), 'cancel releases funds');
select pg_temp.expect_error(format($$select public.cancel_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001','%s')$$, (select r2 from r)), 'WITHDRAWAL_NOT_CANCELLABLE');
select pg_temp.expect_error(format($$select public.cancel_wallet_withdrawal_server('34000000-0000-0000-0000-000000000003','%s')$$, (select r1 from r)), 'WITHDRAWAL_NOT_FOUND');

-- Review: only operators, never of oneself, reject needs a reason.
select pg_temp.expect_error(format($$select public.review_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001','%s',true,null)$$, (select r1 from r)), 'WITHDRAWAL_ACTOR_FORBIDDEN');
select pg_temp.expect_error(format($$select public.review_wallet_withdrawal_server('34000000-0000-0000-0000-000000000002','%s',false,'no')$$, (select r1 from r)), 'WITHDRAWAL_REASON_REQUIRED');
-- Confirming before approval is refused.
select pg_temp.expect_error(format($$select public.confirm_wallet_withdrawal_server('34000000-0000-0000-0000-000000000002','%s','bank-ref-0001',now())$$, (select r1 from r)), 'WITHDRAWAL_NOT_APPROVED');
select public.review_wallet_withdrawal_server('34000000-0000-0000-0000-000000000002', (select r1::uuid from r), true, null);
select pg_temp.expect(pg_temp.status_of((select r1 from r)), 'APPROVED', 'r1 approved');
select pg_temp.expect(pg_temp.ledger_bal('34000000-0000-0000-0000-000000000001')::text, pg_temp.want(-400000000), 'approval moves no money');
-- Payment confirmation needs a valid reference; the debit is permanent only now.
select pg_temp.expect_error(format($$select public.confirm_wallet_withdrawal_server('34000000-0000-0000-0000-000000000002','%s','Ref con espacios',now())$$, (select r1 from r)), 'WITHDRAWAL_REFERENCE_INVALID');
select pg_temp.expect_error(format($$select public.confirm_wallet_withdrawal_server('34000000-0000-0000-0000-000000000002','%s','bank-ref-0001',now() + interval '1 day')$$, (select r1 from r)), 'WITHDRAWAL_REFERENCE_INVALID');
select public.confirm_wallet_withdrawal_server('34000000-0000-0000-0000-000000000002', (select r1::uuid from r), 'BANK-REF-0001', now());
select pg_temp.expect(pg_temp.status_of((select r1 from r)), 'PAID', 'r1 paid');
select pg_temp.expect(pg_temp.ledger_bal('34000000-0000-0000-0000-000000000001')::text, pg_temp.want(-400000000), 'captured funds stay out of the available balance');
select pg_temp.expect((public.confirm_wallet_withdrawal_server('34000000-0000-0000-0000-000000000002', (select r1::uuid from r), 'bank-ref-0001', now())->>'idempotentReplay'), 'true', 'confirm replay');
select pg_temp.expect_error(format($$select public.confirm_wallet_withdrawal_server('34000000-0000-0000-0000-000000000002','%s','bank-ref-9999',now())$$, (select r1 from r)), 'WITHDRAWAL_REPLAY_CONFLICT');
select pg_temp.expect_error(format($$select public.fail_wallet_withdrawal_server('34000000-0000-0000-0000-000000000002','%s','intento sobre pago confirmado')$$, (select r1 from r)), 'WITHDRAWAL_NOT_APPROVED');
select pg_temp.expect_error(format($$select public.cancel_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001','%s')$$, (select r1 from r)), 'WITHDRAWAL_NOT_CANCELLABLE');

-- r3: approved, then the bank payment fails: funds are released with evidence; no debit.
create temp table r3 as select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',300000000,'wd-key-0003-bb')->>'requestId' id;
grant select on r3 to service_role;
select public.review_wallet_withdrawal_server('34000000-0000-0000-0000-000000000003', (select id::uuid from r3), true, null);
select pg_temp.expect_error(format($$select public.fail_wallet_withdrawal_server('34000000-0000-0000-0000-000000000003','%s','x')$$, (select id from r3)), 'WITHDRAWAL_REASON_REQUIRED');
select public.fail_wallet_withdrawal_server('34000000-0000-0000-0000-000000000003', (select id::uuid from r3), 'el banco rechazo la transferencia');
select pg_temp.expect(pg_temp.status_of((select id from r3)), 'FAILED', 'r3 failed');
select pg_temp.expect(pg_temp.ledger_bal('34000000-0000-0000-0000-000000000001')::text, pg_temp.want(-400000000), 'failed payment releases funds');

-- r4: unreviewed request past its deadline is released by the sweep (time-travel done as the table owner).
create temp table r4 as select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',100000000,'wd-key-0004-aa')->>'requestId' id;
grant select on r4 to service_role;
select pg_temp.expect(pg_temp.ledger_bal('34000000-0000-0000-0000-000000000001')::text, pg_temp.want(-500000000), 'r4 reserved');
reset role;
alter table public.wallet_withdrawal_requests disable trigger wallet_withdrawal_requests_guard;
alter table public.wallet_fund_holds_v2 disable trigger wallet_fund_holds_v2_guard;
update public.wallet_withdrawal_requests set expires_at = now() - interval '1 minute' where id = (select id::uuid from r4);
update public.wallet_fund_holds_v2 set expires_at = now() - interval '1 minute' where id = (select hold_id from public.wallet_withdrawal_requests where id = (select id::uuid from r4));
alter table public.wallet_withdrawal_requests enable trigger wallet_withdrawal_requests_guard;
alter table public.wallet_fund_holds_v2 enable trigger wallet_fund_holds_v2_guard;
set local role service_role;
select pg_temp.expect(public.get_wallet_withdrawal_reconciliation_server()->>'requested_past_deadline', '1', 'overdue visible in reconciliation');
select pg_temp.expect(public.expire_wallet_withdrawals_server(10)::text, '1', 'sweep expires one request');
select pg_temp.expect(pg_temp.status_of((select id from r4)), 'EXPIRED', 'r4 expired');
select pg_temp.expect(pg_temp.ledger_bal('34000000-0000-0000-0000-000000000001')::text, pg_temp.want(-400000000), 'expiry releases funds');

-- Separate payer: when required, the approver cannot also confirm; a bank reference can never be reused.
select public.set_wallet_withdrawal_gate_server('34000000-0000-0000-0000-000000000002',true,true,'exigir pagador distinto');
create temp table r5 as select public.request_wallet_withdrawal_server('34000000-0000-0000-0000-000000000001',100000000,'wd-key-0005-aa')->>'requestId' id;
grant select on r5 to service_role;
select public.review_wallet_withdrawal_server('34000000-0000-0000-0000-000000000002', (select id::uuid from r5), true, null);
select pg_temp.expect_error(format($$select public.confirm_wallet_withdrawal_server('34000000-0000-0000-0000-000000000002','%s','bank-ref-0005',now())$$, (select id from r5)), 'WITHDRAWAL_SEPARATE_PAYER_REQUIRED');
select pg_temp.expect_sqlstate(format($$select public.confirm_wallet_withdrawal_server('34000000-0000-0000-0000-000000000003','%s','bank-ref-0001',now())$$, (select id from r5)), '23505');
select public.confirm_wallet_withdrawal_server('34000000-0000-0000-0000-000000000003', (select id::uuid from r5), 'bank-ref-0005', now());
select pg_temp.expect(pg_temp.status_of((select id from r5)), 'PAID', 'r5 paid by a different operator');
select pg_temp.expect(pg_temp.ledger_bal('34000000-0000-0000-0000-000000000001')::text, pg_temp.want(-500000000), 'second payment debits');

-- Reconciliation is clean, ledger equals cache, and every action left an event.
select pg_temp.expect((public.get_wallet_withdrawal_reconciliation_server() = '{"paid_without_captured_hold": 0, "captured_hold_not_paid": 0, "released_hold_still_open": 0, "requested_past_deadline": 0, "approved_older_than_3_days": 0}'::jsonb)::text, 'true', 'reconciliation clean');
select pg_temp.expect(pg_temp.cache_bal('34000000-0000-0000-0000-000000000001')::text, pg_temp.want(-500000000), 'cache equals ledger at the end');
reset role;
do $e$ begin
  if (select count(*) from public.wallet_withdrawal_events) < 13 then raise exception 'events missing'; end if;
  begin update public.wallet_withdrawal_events set action = 'cancel'; raise exception 'events must be immutable';
  exception when others then if sqlerrm <> 'WALLET_WITHDRAWAL_IMMUTABLE' then raise; end if; end;
  begin delete from public.wallet_withdrawal_requests; raise exception 'requests must not be deletable';
  exception when others then if sqlerrm <> 'WALLET_WITHDRAWAL_IMMUTABLE' then raise; end if; end;
  begin update public.wallet_withdrawal_requests set status = 'REQUESTED' where status = 'PAID'; raise exception 'terminal states must hold';
  exception when others then if sqlerrm <> 'WALLET_WITHDRAWAL_TERMINAL' then raise; end if; end;
end $e$;
-- Status read for the application layer (the hold gate is not readable by service_role).
set local role service_role;
select pg_temp.expect((public.get_wallet_withdrawal_status_server() ->> 'hold_gate_enabled'), 'true', 'status reports the hold gate');
select pg_temp.expect((public.get_wallet_withdrawal_status_server() ->> 'gate_enabled'), 'true', 'status reports the wallet gate');
select pg_temp.expect((public.get_wallet_withdrawal_status_server() ->> 'policy_enforced'), 'true', 'status reports the policy');

-- The unbound verify functions can no longer be executed by anyone.
reset role;
do $u$ begin
  if has_function_privilege('service_role', 'public.verify_wallet_payout_destination_server(uuid,uuid,text)', 'EXECUTE')
     or has_function_privilege('service_role', 'public.verify_payout_destination_server(uuid,uuid,text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.verify_reviewed_payout_destination_server(uuid,uuid,text,text)', 'EXECUTE') then
    raise exception 'unbound verification must not be executable';
  end if;
end $u$;

-- Investment destinations: same binding, and the queue is filtered in SQL.
insert into public.investment_participant_profiles(user_id, investment_role) values ('34000000-0000-0000-0000-000000000001', 'PARTICIPANT') on conflict (user_id) do nothing;
update public.investment_participant_profiles
  set bank_account_masked = 'Bancolombia ****1234', payout_destination_fingerprint = 'inv-fingerprint-aaaa', payout_destination_changed_at = now()
  where user_id = '34000000-0000-0000-0000-000000000001';
set local role service_role;
select pg_temp.expect((select count(*) from public.list_pending_payout_destinations_server(200) where user_id = '34000000-0000-0000-0000-000000000001'::uuid)::text, '1', 'investment destination is pending');
select pg_temp.expect_error($$select public.verify_reviewed_payout_destination_server('34000000-0000-0000-0000-000000000002','34000000-0000-0000-0000-000000000001','inv-fingerprint-zzzz','certificacion bancaria revisada')$$,'payout destination changed');
select pg_temp.expect_error($$select public.verify_reviewed_payout_destination_server('34000000-0000-0000-0000-000000000001','34000000-0000-0000-0000-000000000001','inv-fingerprint-aaaa','certificacion bancaria revisada')$$,'not authorized');
select public.verify_reviewed_payout_destination_server('34000000-0000-0000-0000-000000000002','34000000-0000-0000-0000-000000000001','inv-fingerprint-aaaa','certificacion bancaria revisada');
select pg_temp.expect((select count(*) from public.list_pending_payout_destinations_server(200) where user_id = '34000000-0000-0000-0000-000000000001'::uuid)::text, '0', 'verified investment destination leaves the queue');

rollback;
