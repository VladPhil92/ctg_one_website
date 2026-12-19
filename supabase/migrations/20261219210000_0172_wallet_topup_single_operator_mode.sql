-- 0172: opt-in single-operator reconciliation mode for wallet top-ups.
--
-- Default is OFF: behaviour is identical to 0086 (verifier and reconciler must
-- be different humans). A SUPER_ADMIN may switch the mode on, with a mandatory
-- reason, for organisations that have only one operator. While on, only a
-- SUPER_ADMIN may reconcile a claim they verified themselves; the claim and the
-- admin audit log are marked auto_reconciled. Ledger posting is unchanged.
-- Privileges of reconcile_wallet_topup_claim stay as left by 0112 (server only).

create table public.wallet_topup_single_operator_mode (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  reason text,
  changed_by uuid references auth.users(id),
  changed_at timestamptz not null default now(),
  check (not enabled or length(btrim(coalesce(reason, ''))) >= 10)
);
insert into public.wallet_topup_single_operator_mode(singleton, enabled) values (true, false);
alter table public.wallet_topup_single_operator_mode enable row level security;
revoke all on public.wallet_topup_single_operator_mode from public, anon, authenticated;

alter table public.wallet_topup_claims
  add column auto_reconciled boolean not null default false;

create or replace function public.set_wallet_topup_single_operator_mode_server(
  p_actor_user_id uuid,
  p_enabled boolean,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_actor_user_id is null or p_enabled is null then raise exception 'ADMIN_ACTOR_FORBIDDEN'; end if;
  perform set_config('request.jwt.claim.sub', p_actor_user_id::text, true);
  if not exists (select 1 from public.profiles p where p.id = p_actor_user_id and p.role = 'admin')
     or public.get_investment_role() <> 'SUPER_ADMIN' then
    raise exception 'ADMIN_ACTOR_FORBIDDEN';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 10 then
    raise exception 'WALLET_TOPUP_SINGLE_OPERATOR_REASON_REQUIRED';
  end if;

  update public.wallet_topup_single_operator_mode
  set enabled = p_enabled,
      reason = btrim(p_reason),
      changed_by = p_actor_user_id,
      changed_at = now()
  where singleton;

  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (
    p_actor_user_id,
    'set_wallet_topup_single_operator_mode',
    'wallet_topup_single_operator_mode',
    '00000000-0000-0000-0000-000000000172'::uuid,
    jsonb_build_object('enabled', p_enabled, 'reason', btrim(p_reason))
  );

  return jsonb_build_object('enabled', p_enabled);
end;
$$;

revoke all on function public.set_wallet_topup_single_operator_mode_server(uuid, boolean, text)
  from public, anon, authenticated, service_role;
grant execute on function public.set_wallet_topup_single_operator_mode_server(uuid, boolean, text)
  to service_role;

create or replace function public.reconcile_wallet_topup_claim(
  p_claim_id uuid,
  p_admin_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim public.wallet_topup_claims%rowtype;
  v_tx public.transactions%rowtype;
  v_wallet public.wallets%rowtype;
  v_user_account_id uuid;
  v_clearing_account_id uuid;
  v_entry_id uuid;
  v_balance_before bigint;
  v_balance_after bigint;
  v_reference_authority text;
  v_single_operator boolean := false;
begin
  if not public.is_admin() then raise exception 'not authorized'; end if;

  select c.* into v_claim
  from public.wallet_topup_claims c
  where c.id = p_claim_id
  for update;

  if v_claim.id is null then raise exception 'WALLET_TOPUP_CLAIM_NOT_FOUND'; end if;
  if v_claim.state = 'reconciled' then
    return jsonb_build_object(
      'claimId', v_claim.id,
      'transactionId', v_claim.transaction_id,
      'state', v_claim.state,
      'idempotentReplay', true
    );
  end if;
  if v_claim.state <> 'verified' then raise exception 'WALLET_TOPUP_NOT_VERIFIED'; end if;
  if v_claim.verified_by = auth.uid() then
    -- Break-glass for a single-operator organisation: only an active mode AND a
    -- SUPER_ADMIN actor may self-reconcile. Everything else stays fail-closed.
    if coalesce((select m.enabled from public.wallet_topup_single_operator_mode m where m.singleton), false)
       and public.get_investment_role() = 'SUPER_ADMIN' then
      v_single_operator := true;
    else
      raise exception 'WALLET_TOPUP_INDEPENDENT_RECONCILER_REQUIRED';
    end if;
  end if;

  select t.* into v_tx
  from public.transactions t
  where t.id = v_claim.transaction_id
  for update;

  if v_tx.id is null then raise exception 'WALLET_TOPUP_TRANSACTION_NOT_FOUND'; end if;
  if v_tx.type <> 'deposit' or v_tx.status <> 'pending' then raise exception 'WALLET_TOPUP_TRANSACTION_STATE_INVALID'; end if;
  if v_tx.user_id <> v_claim.user_id
     or v_tx.method <> v_claim.rail
     or v_tx.amount_cents <> v_claim.amount_cents
     or public.normalize_wallet_topup_reference(v_tx.external_reference) <> v_claim.normalized_reference then
    raise exception 'WALLET_TOPUP_TRANSACTION_MISMATCH';
  end if;

  select w.* into v_wallet
  from public.wallets w
  where w.user_id = v_claim.user_id
  for update;

  if v_wallet.id is null then raise exception 'WALLET_TOPUP_WALLET_NOT_FOUND'; end if;
  if v_wallet.currency <> 'COP' then raise exception 'WALLET_TOPUP_CURRENCY_INVALID'; end if;

  select a.id into v_user_account_id
  from public.wallet_accounts_v2 a
  where a.user_id = v_claim.user_id
    and a.account_kind = 'user_available'
    and a.currency = 'COP'
    and a.status = 'active';

  select a.id into v_clearing_account_id
  from public.wallet_accounts_v2 a
  where a.user_id is null
    and a.account_code = 'COP_EXTERNAL_CLEARING'
    and a.currency = 'COP'
    and a.status = 'active';

  if v_user_account_id is null or v_clearing_account_id is null then
    raise exception 'WALLET_TOPUP_LEDGER_ACCOUNT_MISSING';
  end if;

  v_balance_before := public._wallet_ledger_balance_cents(v_claim.user_id);
  if v_wallet.balance_cents <> v_balance_before then
    raise exception 'WALLET_TOPUP_COMPATIBILITY_CACHE_DRIFT';
  end if;

  v_entry_id := gen_random_uuid();

  insert into public.wallet_journal_entries_v2(
    id,
    subject_user_id,
    event_type,
    status,
    currency,
    idempotency_key,
    source_type,
    source_id,
    external_reference,
    occurred_at,
    posted_at,
    metadata
  ) values (
    v_entry_id,
    v_claim.user_id,
    'ledger.topup',
    'posted',
    'COP',
    'ledger.topup:' || v_claim.id::text,
    'wallet_topup_claim',
    v_claim.id,
    v_claim.normalized_reference,
    clock_timestamp(),
    clock_timestamp(),
    jsonb_build_object(
      'authoritative', true,
      'claimId', v_claim.id,
      'transactionId', v_tx.id,
      'rail', v_claim.rail,
      'reconciledBy', auth.uid(),
      'autoReconciled', v_single_operator
    )
  );

  insert into public.wallet_journal_postings_v2(entry_id, account_id, amount_cents, memo)
  values
    (v_entry_id, v_user_account_id, v_claim.amount_cents, 'Reconciled Saldo CTG top-up'),
    (v_entry_id, v_clearing_account_id, -v_claim.amount_cents, 'External COP clearing');

  perform public._wallet_ledger_assert_balanced(v_entry_id);

  insert into public.wallet_transaction_references_v2(
    subject_user_id,
    journal_entry_id,
    authority,
    reference_kind,
    reference_value
  ) values (
    v_claim.user_id,
    v_entry_id,
    'ctg-ledger',
    'topup_claim',
    v_claim.id::text
  );

  v_reference_authority := case when v_claim.rail = 'bre_b_qr' then 'bre_b' else 'bank' end;
  insert into public.wallet_transaction_references_v2(
    subject_user_id,
    journal_entry_id,
    authority,
    reference_kind,
    reference_value
  ) values (
    v_claim.user_id,
    v_entry_id,
    v_reference_authority,
    'payment_reference',
    v_claim.normalized_reference
  );

  update public.wallets
  set balance_cents = v_balance_before + v_claim.amount_cents,
      updated_at = now()
  where id = v_wallet.id;

  update public.transactions
  set status = 'approved',
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      admin_notes = coalesce(nullif(btrim(coalesce(p_admin_notes, '')), ''), admin_notes)
  where id = v_tx.id;

  update public.wallet_topup_claims
  set state = 'reconciled',
      auto_reconciled = v_single_operator,
      reconciled_by = auth.uid(),
      reconciled_at = now(),
      updated_at = now()
  where id = p_claim_id;

  v_balance_after := public._wallet_ledger_balance_cents(v_claim.user_id);
  if v_balance_after <> v_balance_before + v_claim.amount_cents then
    raise exception 'WALLET_TOPUP_LEDGER_POSTING_MISMATCH';
  end if;

  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (
    auth.uid(),
    'reconcile_wallet_topup_claim',
    'wallet_topup_claims',
    p_claim_id,
    jsonb_build_object(
      'transaction_id', v_tx.id,
      'wallet_id', v_wallet.id,
      'journal_entry_id', v_entry_id,
      'amount_cents', v_claim.amount_cents,
      'balance_before_cents', v_balance_before,
      'balance_after_cents', v_balance_after,
      'rail', v_claim.rail,
      'normalized_reference', v_claim.normalized_reference,
      'verified_by', v_claim.verified_by,
      'balance_authority', 'ctg_ledger_v2',
      'auto_reconciled', v_single_operator,
      'single_operator_mode', v_single_operator
    )
  );

  return jsonb_build_object(
    'claimId', p_claim_id,
    'transactionId', v_tx.id,
    'journalEntryId', v_entry_id,
    'state', 'reconciled',
    'creditedCents', v_claim.amount_cents,
    'balanceCents', v_balance_after,
    'balanceAuthority', 'ctg_ledger_v2',
    'autoReconciled', v_single_operator,
    'idempotentReplay', false
  );
end;
$$;
