-- 0192: post crypto top-up credits to the canonical Saldo CTG ledger and let the
-- SUPER_ADMIN reconcile claims held in manual_review.
--
-- Problem 1. confirm_wallet_crypto_topup_server (0154) credits only the legacy
-- wallets.balance_cents cache. Since 0086 the authoritative balance is the sum of
-- authoritative journal postings, so a crypto credit would be invisible in the
-- ledger-derived balance and would leave the cache out of sync (the COP top-up
-- path then refuses with WALLET_TOPUP_COMPATIBILITY_CACHE_DRIFT).
--
-- Problem 2. A claim on the shared operator address is parked in manual_review
-- ("requires operator reconciliation") but no function existed to resolve it.
--
-- This migration:
--   1. adds private._post_wallet_crypto_topup_credit, one shared posting routine
--      with the same guarantees as the COP reconciliation: balanced double entry,
--      a unique blockchain reference per transaction hash, cache == ledger before
--      and after, and an idempotent replay;
--   2. re-points confirm_wallet_crypto_topup_server (automatic, claimant-specific
--      address only) at that routine, keeping its signature and grants;
--   3. adds reconcile_wallet_crypto_topup_server and reject_wallet_crypto_topup_server
--      for SUPER_ADMIN only, each with a mandatory written reason and an audit row.
--
-- No browser role can execute any of these functions. Nothing here moves money by
-- itself: a credit still requires the on-chain facts recorded on the claim.

create or replace function private._post_wallet_crypto_topup_credit(
  p_claim_id uuid,
  p_confirmations integer,
  p_received_amount numeric,
  p_validation_data jsonb,
  p_actor_user_id uuid,
  p_mode text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim public.wallet_crypto_topup_claims%rowtype;
  v_wallet public.wallets%rowtype;
  v_user_account_id uuid;
  v_clearing_account_id uuid;
  v_entry_id uuid;
  v_balance_before bigint;
  v_balance_after bigint;
begin
  if p_mode not in ('auto', 'manual') then raise exception 'CRYPTO_TOPUP_MODE_INVALID'; end if;

  select * into v_claim from public.wallet_crypto_topup_claims where id = p_claim_id for update;
  if v_claim.id is null then raise exception 'CRYPTO_TOPUP_CLAIM_NOT_FOUND'; end if;
  if v_claim.state = 'confirmed' then
    return jsonb_build_object('claimId', v_claim.id, 'state', 'confirmed',
      'creditedCents', v_claim.amount_cents, 'idempotentReplay', true);
  end if;
  if v_claim.state = 'rejected' then raise exception 'CRYPTO_TOPUP_CLAIM_REJECTED'; end if;

  if p_mode = 'auto' then
    if v_claim.settlement_binding <> 'claimant-specific-address' or v_claim.deposit_address_id is null then
      raise exception 'CRYPTO_TOPUP_AUTO_SETTLEMENT_BINDING_REQUIRED';
    end if;
  elsif v_claim.state <> 'manual_review' then
    raise exception 'CRYPTO_TOPUP_NOT_IN_MANUAL_REVIEW';
  end if;

  if p_received_amount is null or p_received_amount < v_claim.crypto_amount_expected then
    raise exception 'CRYPTO_TOPUP_RECEIVED_AMOUNT_INSUFFICIENT';
  end if;

  select * into v_wallet from public.wallets where user_id = v_claim.user_id for update;
  if v_wallet.id is null then raise exception 'CRYPTO_TOPUP_WALLET_NOT_FOUND'; end if;
  if v_wallet.currency <> 'COP' then raise exception 'CRYPTO_TOPUP_WALLET_CURRENCY_INVALID'; end if;

  select a.id into v_user_account_id
  from public.wallet_accounts_v2 a
  where a.user_id = v_claim.user_id and a.account_kind = 'user_available'
    and a.currency = 'COP' and a.status = 'active';
  select a.id into v_clearing_account_id
  from public.wallet_accounts_v2 a
  where a.user_id is null and a.account_code = 'COP_EXTERNAL_CLEARING'
    and a.currency = 'COP' and a.status = 'active';
  if v_user_account_id is null or v_clearing_account_id is null then
    raise exception 'CRYPTO_TOPUP_LEDGER_ACCOUNT_MISSING';
  end if;

  v_balance_before := public._wallet_ledger_balance_cents(v_claim.user_id);
  if v_wallet.balance_cents <> v_balance_before then
    raise exception 'CRYPTO_TOPUP_COMPATIBILITY_CACHE_DRIFT';
  end if;

  update public.transactions
  set status = 'approved',
      reviewed_at = now(),
      reviewed_by = p_actor_user_id,
      admin_notes = case
        when p_mode = 'auto' then 'Automatically validated on-chain against claimant-specific destination'
        else 'Reconciled by SUPER_ADMIN after independent on-chain verification'
      end
  where id = v_claim.transaction_id and status = 'pending';
  if not found then raise exception 'CRYPTO_TOPUP_TRANSACTION_STATE_INVALID'; end if;

  v_entry_id := gen_random_uuid();
  insert into public.wallet_journal_entries_v2(
    id, subject_user_id, event_type, status, currency, idempotency_key,
    source_type, source_id, external_reference, occurred_at, posted_at, metadata
  ) values (
    v_entry_id, v_claim.user_id, 'ledger.topup', 'posted', 'COP',
    'ledger.crypto_topup:' || v_claim.id::text,
    'wallet_crypto_topup_claim', v_claim.id, v_claim.normalized_tx_hash,
    clock_timestamp(), clock_timestamp(),
    jsonb_build_object(
      'authoritative', true,
      'claimId', v_claim.id,
      'transactionId', v_claim.transaction_id,
      'asset', v_claim.asset,
      'network', v_claim.network,
      'settlementMode', p_mode,
      'reconciledBy', p_actor_user_id
    )
  );
  insert into public.wallet_journal_postings_v2(entry_id, account_id, amount_cents, memo)
  values
    (v_entry_id, v_user_account_id, v_claim.amount_cents, 'Crypto top-up credited to Saldo CTG'),
    (v_entry_id, v_clearing_account_id, -v_claim.amount_cents, 'External COP clearing');
  perform public._wallet_ledger_assert_balanced(v_entry_id);

  -- One on-chain transaction can back exactly one credit, across every rail.
  insert into public.wallet_transaction_references_v2(
    subject_user_id, journal_entry_id, authority, reference_kind, reference_value
  ) values
    (v_claim.user_id, v_entry_id, 'ctg-ledger', 'crypto_topup_claim', v_claim.id::text),
    (v_claim.user_id, v_entry_id, 'blockchain', 'tx_hash', v_claim.normalized_tx_hash);

  update public.wallets
  set balance_cents = v_balance_before + v_claim.amount_cents, updated_at = now()
  where id = v_wallet.id;

  update public.wallet_crypto_topup_claims
  set state = 'confirmed',
      confirmations = greatest(coalesce(p_confirmations, confirmations, 0), 0),
      onchain_received_amount = p_received_amount,
      validation_data = coalesce(p_validation_data, '{}'::jsonb),
      validation_checked_at = now(),
      confirmed_at = now(),
      credited_at = now(),
      updated_at = now()
  where id = v_claim.id;

  v_balance_after := public._wallet_ledger_balance_cents(v_claim.user_id);
  if v_balance_after <> v_balance_before + v_claim.amount_cents then
    raise exception 'CRYPTO_TOPUP_LEDGER_POSTING_MISMATCH';
  end if;

  if p_actor_user_id is not null then
    insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
    values (
      p_actor_user_id,
      'reconcile_wallet_crypto_topup',
      'wallet_crypto_topup_claims',
      v_claim.id,
      jsonb_build_object(
        'journal_entry_id', v_entry_id,
        'transaction_id', v_claim.transaction_id,
        'amount_cents', v_claim.amount_cents,
        'asset', v_claim.asset,
        'network', v_claim.network,
        'normalized_tx_hash', v_claim.normalized_tx_hash,
        'received_amount', p_received_amount,
        'expected_amount', v_claim.crypto_amount_expected,
        'balance_before_cents', v_balance_before,
        'balance_after_cents', v_balance_after,
        'note', p_note
      )
    );
  end if;

  return jsonb_build_object(
    'claimId', v_claim.id, 'state', 'confirmed', 'creditedCents', v_claim.amount_cents,
    'journalEntryId', v_entry_id, 'balanceCents', v_balance_after,
    'balanceAuthority', 'ctg_ledger_v2', 'idempotentReplay', false
  );
end;
$$;

revoke all on function private._post_wallet_crypto_topup_credit(uuid, integer, numeric, jsonb, uuid, text, text)
  from public, anon, authenticated, service_role;

-- Automatic path: same signature and grants as 0154, now ledger-authoritative.
create or replace function public.confirm_wallet_crypto_topup_server(
  p_claim_id uuid,
  p_confirmations integer,
  p_received_amount numeric,
  p_validation_data jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'CRYPTO_TOPUP_SERVER_ROLE_REQUIRED'; end if;
  return private._post_wallet_crypto_topup_credit(
    p_claim_id, p_confirmations, p_received_amount, p_validation_data, null, 'auto', null);
end;
$$;

revoke all on function public.confirm_wallet_crypto_topup_server(uuid, integer, numeric, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.confirm_wallet_crypto_topup_server(uuid, integer, numeric, jsonb)
  to service_role;

-- Manual path: SUPER_ADMIN credits a claim held in manual_review after checking
-- the transaction on a public block explorer. An underpayment is never credited.
create or replace function public.reconcile_wallet_crypto_topup_server(
  p_actor_user_id uuid,
  p_claim_id uuid,
  p_received_amount numeric,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'CRYPTO_TOPUP_SERVER_ROLE_REQUIRED'; end if;
  perform public._assert_investment_server_actor(p_actor_user_id, null, false, true);
  if length(btrim(coalesce(p_note, ''))) < 10 then raise exception 'CRYPTO_TOPUP_RECONCILIATION_NOTE_REQUIRED'; end if;
  return private._post_wallet_crypto_topup_credit(
    p_claim_id, null, p_received_amount,
    jsonb_build_object('manualReconciliation', true, 'reconciledBy', p_actor_user_id, 'note', btrim(p_note)),
    p_actor_user_id, 'manual', btrim(p_note));
end;
$$;

revoke all on function public.reconcile_wallet_crypto_topup_server(uuid, uuid, numeric, text)
  from public, anon, authenticated, service_role;
grant execute on function public.reconcile_wallet_crypto_topup_server(uuid, uuid, numeric, text)
  to service_role;

-- Manual rejection of a claim held in manual_review (payment not found, wrong
-- destination, wrong asset, shortfall the operator will not honour).
create or replace function public.reject_wallet_crypto_topup_server(
  p_actor_user_id uuid,
  p_claim_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim public.wallet_crypto_topup_claims%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'CRYPTO_TOPUP_SERVER_ROLE_REQUIRED'; end if;
  perform public._assert_investment_server_actor(p_actor_user_id, null, false, true);
  if length(btrim(coalesce(p_reason, ''))) < 10 then raise exception 'CRYPTO_TOPUP_REJECTION_REASON_REQUIRED'; end if;

  select * into v_claim from public.wallet_crypto_topup_claims where id = p_claim_id for update;
  if v_claim.id is null then raise exception 'CRYPTO_TOPUP_CLAIM_NOT_FOUND'; end if;
  if v_claim.state = 'rejected' then
    return jsonb_build_object('claimId', v_claim.id, 'state', 'rejected', 'idempotentReplay', true);
  end if;
  if v_claim.state <> 'manual_review' then raise exception 'CRYPTO_TOPUP_NOT_IN_MANUAL_REVIEW'; end if;

  update public.wallet_crypto_topup_claims
  set state = 'rejected', rejected_at = now(), rejection_reason = btrim(p_reason), updated_at = now()
  where id = v_claim.id;

  update public.transactions
  set status = 'rejected', reviewed_at = now(), reviewed_by = p_actor_user_id,
      admin_notes = 'Rejected by SUPER_ADMIN: ' || btrim(p_reason)
  where id = v_claim.transaction_id and status = 'pending';

  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (
    p_actor_user_id, 'reject_wallet_crypto_topup', 'wallet_crypto_topup_claims', v_claim.id,
    jsonb_build_object('normalized_tx_hash', v_claim.normalized_tx_hash, 'asset', v_claim.asset,
      'amount_cents', v_claim.amount_cents, 'reason', btrim(p_reason))
  );

  return jsonb_build_object('claimId', v_claim.id, 'state', 'rejected', 'idempotentReplay', false);
end;
$$;

revoke all on function public.reject_wallet_crypto_topup_server(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.reject_wallet_crypto_topup_server(uuid, uuid, text)
  to service_role;

comment on function public.reconcile_wallet_crypto_topup_server(uuid, uuid, numeric, text) is
  'SUPER_ADMIN-only credit of a manual_review crypto top-up to the canonical ledger. Underpayments are never credited.';
