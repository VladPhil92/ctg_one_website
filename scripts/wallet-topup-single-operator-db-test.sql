-- Behaviour proof for migration 0172 (single-operator COP top-up reconciliation), exercised through the
-- same server-only wrappers the admin API calls. Disposable database only, after all migrations.
-- Everything is rolled back.
\set ON_ERROR_STOP on
begin;
do $g$ begin
  if current_setting('ctg.financial_test_target', true) is distinct from 'local-ephemeral-supabase' then
    raise exception 'FINANCIAL_TEST_TARGET_REQUIRED';
  end if;
end $g$;

create function pg_temp.uid(n integer) returns uuid language sql as $$ select ('39000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.expect(p_got text, p_want text, p_what text) returns void language plpgsql as $$
begin if p_got is distinct from p_want then raise exception 'FAILED %: expected %, got %', p_what, p_want, p_got; end if; end $$;
-- Runs a statement and returns the raised error text, or 'ok'.
create function pg_temp.attempt(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlerrm; end $$;

-- 0 = SUPER_ADMIN, 1 = verified claimant, 2 = FINANCE_ADMIN (not SUPER_ADMIN).
insert into auth.users(id, email) select pg_temp.uid(n), 'singleop' || n || '@example.test' from generate_series(0, 2) n;
insert into public.profiles(id, email) select pg_temp.uid(n), 'singleop' || n || '@example.test' from generate_series(0, 2) n on conflict do nothing;
insert into private.verified_identity_people(fingerprint, user_id) values (lpad(to_hex(3001), 64, '0'), pg_temp.uid(1));
alter table private.verified_identity_documents disable trigger verified_document_review_attestation;
insert into private.verified_identity_documents(fingerprint, user_id, submission_id, document_kind, issuing_country, verified_by)
  values (lpad(to_hex(3002), 64, '0'), pg_temp.uid(1), pg_temp.uid(9), 'CO_CC', 'CO', pg_temp.uid(2));
alter table private.verified_identity_documents enable trigger verified_document_review_attestation;
update public.profiles set kyc_status = 'verified' where id = pg_temp.uid(1);
update public.profiles set role = 'admin' where id in (pg_temp.uid(0), pg_temp.uid(2));
insert into private.ctg_superadmin_owner(singleton, user_id) values (true, pg_temp.uid(0));
insert into public.investment_participant_profiles(user_id, investment_role) values (pg_temp.uid(0), 'SUPER_ADMIN')
  on conflict (user_id) do update set investment_role = 'SUPER_ADMIN';
insert into public.investment_participant_profiles(user_id, investment_role) values (pg_temp.uid(2), 'FINANCE_ADMIN')
  on conflict (user_id) do update set investment_role = 'FINANCE_ADMIN';

select set_config('request.jwt.claim.role', 'service_role', true);
select set_config('request.jwt.claim.sub', pg_temp.uid(1)::text, true);

create function pg_temp.claim(p_ref text, p_amount bigint, p_hash text) returns uuid language plpgsql as $$
begin
  perform public.submit_wallet_topup_claim_server(pg_temp.uid(1), 'bank_transfer', p_amount, p_ref,
    pg_temp.uid(1)::text || '/wallet-topups/' || repeat(p_hash, 64) || '.pdf', repeat(p_hash, 64), 'receipt.pdf', 'application/pdf',
    repeat(case p_hash when 'a' then 'b' else 'e' end, 64));
  return (select id from public.wallet_topup_claims where user_id = pg_temp.uid(1) and amount_cents = p_amount);
end $$;

do $$
declare
  su uuid := pg_temp.uid(0);
  fa uuid := pg_temp.uid(2);
  u1 uuid := pg_temp.uid(1);
  ca uuid := pg_temp.claim('SO-A-1001', 100000, 'a');
  cb uuid := pg_temp.claim('SO-B-2002', 50000, 'c');
  r jsonb;
begin
  perform pg_temp.expect(public._wallet_ledger_balance_cents(u1)::text, '0', 'claim creation moves no money');
  perform pg_temp.expect((select enabled::text from public.wallet_topup_single_operator_mode), 'false', 'mode is off by default');

  -- Mode OFF: a SUPER_ADMIN who verified a claim still cannot reconcile it (two-person rule).
  perform public.verify_wallet_topup_claim_server(su, ca, 'bank evidence matched');
  perform pg_temp.expect(pg_temp.attempt(format('select public.reconcile_wallet_topup_claim_server(%L, %L, %L)', su, ca, 'self reconcile')),
    'WALLET_TOPUP_INDEPENDENT_RECONCILER_REQUIRED', 'mode off blocks self reconcile');
  perform pg_temp.expect(public._wallet_ledger_balance_cents(u1)::text, '0', 'blocked self reconcile credits nothing');

  -- Only the SUPER_ADMIN may switch the mode, and a reason is mandatory.
  perform pg_temp.expect(pg_temp.attempt(format('select public.set_wallet_topup_single_operator_mode_server(%L, true, %L)', fa, 'only one administrator available')),
    'ADMIN_ACTOR_FORBIDDEN', 'finance admin cannot enable the mode');
  perform pg_temp.expect(pg_temp.attempt(format('select public.set_wallet_topup_single_operator_mode_server(%L, true, %L)', su, 'short')),
    'WALLET_TOPUP_SINGLE_OPERATOR_REASON_REQUIRED', 'reason is mandatory');
  perform pg_temp.expect((select enabled::text from public.wallet_topup_single_operator_mode), 'false', 'failed attempts leave the mode off');
  perform public.set_wallet_topup_single_operator_mode_server(su, true, 'only one administrator available');
  perform pg_temp.expect((select enabled::text from public.wallet_topup_single_operator_mode), 'true', 'mode enabled by SUPER_ADMIN');

  -- Mode ON: a verifier who is not SUPER_ADMIN still cannot self-reconcile.
  perform public.verify_wallet_topup_claim_server(fa, cb, 'bank evidence matched');
  perform pg_temp.expect(pg_temp.attempt(format('select public.reconcile_wallet_topup_claim_server(%L, %L, %L)', fa, cb, 'self reconcile')),
    'WALLET_TOPUP_INDEPENDENT_RECONCILER_REQUIRED', 'mode on does not widen to FINANCE_ADMIN');

  -- Mode ON: the SUPER_ADMIN reconciles the claim they verified, exactly once, through the server wrapper.
  r := public.reconcile_wallet_topup_claim_server(su, ca, 'single operator reconciliation');
  perform pg_temp.expect(r ->> 'state', 'reconciled', 'self reconcile reconciles');
  perform pg_temp.expect((select state from public.wallet_topup_claims where id = ca), 'reconciled', 'claim state');
  perform pg_temp.expect((select auto_reconciled::text from public.wallet_topup_claims where id = ca), 'true', 'claim marked auto_reconciled');
  perform pg_temp.expect(public._wallet_ledger_balance_cents(u1)::text, '100000', 'ledger credited exactly once');
  perform pg_temp.expect((select balance_cents::text from public.wallets where user_id = u1), '100000', 'cache equals ledger');
  perform pg_temp.expect((select details ->> 'auto_reconciled' from public.admin_audit_log
    where action = 'reconcile_wallet_topup_claim' and target_id = ca), 'true', 'audit row marks auto reconciliation');

  -- Replay is idempotent: no second credit.
  r := public.reconcile_wallet_topup_claim_server(su, ca, 'replay');
  perform pg_temp.expect(r ->> 'idempotentReplay', 'true', 'replay is idempotent');
  perform pg_temp.expect(public._wallet_ledger_balance_cents(u1)::text, '100000', 'replay does not double credit');

  -- A different verifier and reconciler is not marked as auto reconciled, even with the mode on.
  r := public.reconcile_wallet_topup_claim_server(su, cb, 'independent reconciliation');
  perform pg_temp.expect((select auto_reconciled::text from public.wallet_topup_claims where id = cb), 'false', 'independent reconciliation is not auto');
  perform pg_temp.expect(public._wallet_ledger_balance_cents(u1)::text, '150000', 'second claim credited');
  perform pg_temp.expect((select balance_cents::text from public.wallets where user_id = u1), '150000', 'cache equals ledger after both');

  -- Turning the mode off restores the two-person rule.
  perform public.set_wallet_topup_single_operator_mode_server(su, false, 'back to two person rule');
  perform pg_temp.expect((select enabled::text from public.wallet_topup_single_operator_mode), 'false', 'mode disabled again');
end $$;

-- The mode table and the switch are server-only.
do $$
begin
  if has_table_privilege('authenticated', 'public.wallet_topup_single_operator_mode', 'SELECT')
     or has_table_privilege('authenticated', 'public.wallet_topup_single_operator_mode', 'UPDATE') then
    raise exception 'authenticated can read or change the single operator mode table';
  end if;
  if has_function_privilege('authenticated', 'public.set_wallet_topup_single_operator_mode_server(uuid,boolean,text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.set_wallet_topup_single_operator_mode_server(uuid,boolean,text)', 'EXECUTE') then
    raise exception 'single operator switch is executable by client roles';
  end if;
end $$;

rollback;
select 'Wallet COP top-up single-operator PostgreSQL contract: PASS' as result;
