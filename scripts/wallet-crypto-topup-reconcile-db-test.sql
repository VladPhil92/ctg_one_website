-- Behaviour proof for migration 0192. Disposable database only, after all migrations. Everything is rolled back.
\set ON_ERROR_STOP on
begin;
do $g$ begin
  if current_setting('ctg.financial_test_target', true) is distinct from 'local-ephemeral-supabase' then
    raise exception 'FINANCIAL_TEST_TARGET_REQUIRED';
  end if;
end $g$;

create function pg_temp.uid(n integer) returns uuid language sql as $$ select ('38000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.expect(p_got text, p_want text, p_what text) returns void language plpgsql as $$
begin if p_got is distinct from p_want then raise exception 'FAILED %: expected %, got %', p_what, p_want, p_got; end if; end $$;
-- Runs a statement and returns the raised error code, or 'ok'.
create function pg_temp.attempt(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlerrm; end $$;

-- 0 = SUPER_ADMIN, 1 and 2 = verified claimants, 3 = unprivileged account.
insert into auth.users(id, email) select pg_temp.uid(n), 'crypto' || n || '@example.test' from generate_series(0, 3) n;
insert into public.profiles(id, email) select pg_temp.uid(n), 'crypto' || n || '@example.test' from generate_series(0, 3) n on conflict do nothing;
insert into private.verified_identity_people(fingerprint, user_id)
  select lpad(to_hex(2000 + n), 64, '0'), pg_temp.uid(n) from generate_series(1, 2) n;
update public.profiles set kyc_status = 'verified' where id in (pg_temp.uid(1), pg_temp.uid(2));
update public.profiles set role = 'admin' where id = pg_temp.uid(0);
insert into private.ctg_superadmin_owner(singleton, user_id) values (true, pg_temp.uid(0));
insert into public.investment_participant_profiles(user_id, investment_role) values (pg_temp.uid(0), 'SUPER_ADMIN')
  on conflict (user_id) do update set investment_role = 'SUPER_ADMIN';

select set_config('request.jwt.claim.role', 'service_role', true);

-- Claim for user n on the shared operator address, parked in manual_review.
create function pg_temp.claim(n integer, tx text) returns uuid language plpgsql as $$
declare q jsonb; c jsonb; v_claim uuid;
begin
  q := public.create_wallet_crypto_quote_v2_server(pg_temp.uid(n), 'BTC', 'bitcoin', 'bc1qsharedoperatoraddress0000000000000000', 100000,
    250000000, 60000, 0.00040000, 'COP', 'coingecko', now(), now() + interval '15 minutes');
  c := public.submit_wallet_crypto_topup_claim_server(pg_temp.uid(n), (q ->> 'quoteId')::uuid, tx,
    pg_temp.uid(n)::text || '/wallet-crypto-topups/' || repeat('a', 40) || '.pdf', repeat('c', 64), 'proof.pdf', 'application/pdf');
  v_claim := (c ->> 'claimId')::uuid;
  perform public.record_wallet_crypto_validation_server(v_claim, 'manual_review', 1, null, '{}'::jsonb, null);
  return v_claim;
end $$;

do $$
declare
  a uuid := pg_temp.uid(0);
  u1 uuid := pg_temp.uid(1);
  c1 uuid := pg_temp.claim(1, '0x' || repeat('1', 64));
  c2 uuid := pg_temp.claim(2, '0x' || repeat('2', 64));
  r jsonb; entries bigint;
begin
  perform pg_temp.expect(public._wallet_ledger_balance_cents(u1)::text, '0', 'claim creation moves no money');
  perform pg_temp.expect((select state from public.wallet_crypto_topup_claims where id = c1), 'manual_review', 'claim parked');

  -- Shared-address claims are never auto-credited.
  perform pg_temp.expect(pg_temp.attempt(format('select public.confirm_wallet_crypto_topup_server(%L, 20, 0.0004, ''{}''::jsonb)', c1)),
    'CRYPTO_TOPUP_AUTO_SETTLEMENT_BINDING_REQUIRED', 'auto path refuses shared address');

  -- Only the SUPER_ADMIN can reconcile; an unprivileged actor cannot.
  perform pg_temp.expect(pg_temp.attempt(format('select public.reconcile_wallet_crypto_topup_server(%L, %L, 0.0004, %L)', pg_temp.uid(3), c1, 'checked on explorer')),
    'INVESTMENT_SUPER_ADMIN_REQUIRED', 'non super admin');
  -- Reasons are mandatory.
  perform pg_temp.expect(pg_temp.attempt(format('select public.reconcile_wallet_crypto_topup_server(%L, %L, 0.0004, %L)', a, c1, 'short')),
    'CRYPTO_TOPUP_RECONCILIATION_NOTE_REQUIRED', 'note required');
  -- An underpayment is never credited.
  perform pg_temp.expect(pg_temp.attempt(format('select public.reconcile_wallet_crypto_topup_server(%L, %L, 0.00039999, %L)', a, c1, 'checked on explorer')),
    'CRYPTO_TOPUP_RECEIVED_AMOUNT_INSUFFICIENT', 'underpayment');
  perform pg_temp.expect(public._wallet_ledger_balance_cents(u1)::text, '0', 'refusals moved no money');

  -- Happy path: ledger, cache, claim, transaction and audit agree.
  r := public.reconcile_wallet_crypto_topup_server(a, c1, 0.0004, 'verified tx on block explorer');
  perform pg_temp.expect(r ->> 'creditedCents', '100000', 'credited cents');
  perform pg_temp.expect(public._wallet_ledger_balance_cents(u1)::text, '100000', 'ledger credited');
  perform pg_temp.expect((select balance_cents from public.wallets where user_id = u1)::text, '100000', 'cache credited');
  perform pg_temp.expect((select state from public.wallet_crypto_topup_claims where id = c1), 'confirmed', 'claim confirmed');
  perform pg_temp.expect((select status from public.transactions t join public.wallet_crypto_topup_claims k on k.transaction_id = t.id where k.id = c1), 'approved', 'transaction approved');
  perform pg_temp.expect((select count(*) from public.admin_audit_log where action = 'reconcile_wallet_crypto_topup' and target_id = c1)::text, '1', 'audit row');
  perform pg_temp.expect((select count(*) from public.wallet_transaction_references_v2 where authority = 'blockchain' and reference_kind = 'tx_hash')::text, '1', 'blockchain reference registered');

  -- Replay is idempotent: no second journal entry, no second credit.
  r := public.reconcile_wallet_crypto_topup_server(a, c1, 0.0004, 'verified tx on block explorer');
  perform pg_temp.expect(r ->> 'idempotentReplay', 'true', 'replay flag');
  select count(*) into entries from public.wallet_journal_entries_v2 where subject_user_id = u1 and event_type = 'ledger.topup';
  perform pg_temp.expect(entries::text, '1', 'one journal entry');
  perform pg_temp.expect(public._wallet_ledger_balance_cents(u1)::text, '100000', 'balance unchanged on replay');

  -- Rejection credits nothing and cannot be reversed into a credit.
  perform pg_temp.expect(pg_temp.attempt(format('select public.reject_wallet_crypto_topup_server(%L, %L, %L)', a, c2, 'short')),
    'CRYPTO_TOPUP_REJECTION_REASON_REQUIRED', 'rejection reason required');
  perform public.reject_wallet_crypto_topup_server(a, c2, 'transaction not found on chain');
  perform pg_temp.expect((select state from public.wallet_crypto_topup_claims where id = c2), 'rejected', 'claim rejected');
  perform pg_temp.expect(public._wallet_ledger_balance_cents(pg_temp.uid(2))::text, '0', 'rejection moved no money');
  perform pg_temp.expect(pg_temp.attempt(format('select public.reconcile_wallet_crypto_topup_server(%L, %L, 0.0004, %L)', a, c2, 'checked on explorer')),
    'CRYPTO_TOPUP_CLAIM_REJECTED', 'rejected claim cannot be credited');

  -- The cache stays in sync with the canonical ledger.
  perform pg_temp.expect((select in_sync::text from public.wallet_ledger_reconciliation_v2 where user_id = u1), 'true', 'ledger/cache in sync');
end $$;

-- No browser role may execute any of the new or changed functions.
do $$
declare f text;
begin
  foreach f in array array[
    'public.reconcile_wallet_crypto_topup_server(uuid,uuid,numeric,text)',
    'public.reject_wallet_crypto_topup_server(uuid,uuid,text)',
    'public.confirm_wallet_crypto_topup_server(uuid,integer,numeric,jsonb)']
  loop
    if has_function_privilege('anon', f, 'EXECUTE') or has_function_privilege('authenticated', f, 'EXECUTE')
       or not has_function_privilege('service_role', f, 'EXECUTE') then
      raise exception 'FAILED privileges for %', f;
    end if;
  end loop;
  if has_function_privilege('service_role', 'private._post_wallet_crypto_topup_credit(uuid,integer,numeric,jsonb,uuid,text,text)', 'EXECUTE') then
    raise exception 'FAILED private posting routine must not be callable by service_role';
  end if;
end $$;

rollback;
