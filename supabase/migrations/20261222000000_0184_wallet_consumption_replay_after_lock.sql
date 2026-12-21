-- 0184: idempotent replay of canonical COP consumption under concurrency.
-- Redefines the 0086 function; the only change is that the wallet row lock is taken
-- before the replay lookup. No signature, grant, balance or operation-gate change.

create or replace function public.consume_wallet_cop_balance_server(
  p_user_id uuid,
  p_amount_cents bigint,
  p_idempotency_key text,
  p_external_reference text,
  p_description text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wallet public.wallets%rowtype;
  v_existing_entry public.wallet_journal_entries_v2%rowtype;
  v_user_account_id uuid;
  v_consumption_account_id uuid;
  v_existing_delta bigint;
  v_entry_id uuid;
  v_balance_before bigint;
  v_balance_after bigint;
  v_key text;
  v_reference text;
begin
  if p_user_id is null then raise exception 'WALLET_CONSUMPTION_USER_REQUIRED'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'WALLET_CONSUMPTION_AMOUNT_INVALID'; end if;

  v_key := lower(btrim(coalesce(p_idempotency_key, '')));
  v_reference := btrim(coalesce(p_external_reference, ''));
  if length(v_key) < 8 or length(v_key) > 128 then raise exception 'WALLET_CONSUMPTION_IDEMPOTENCY_INVALID'; end if;
  if length(v_reference) < 1 or length(v_reference) > 255 then raise exception 'WALLET_CONSUMPTION_REFERENCE_INVALID'; end if;

  -- Serialize on the canonical wallet row BEFORE looking for a replay, so that an
  -- identical concurrent retry sees the committed original instead of failing with
  -- insufficient funds or a unique violation.
  select w.* into v_wallet
  from public.wallets w
  where w.user_id = p_user_id
  for update;

  select e.* into v_existing_entry
  from public.wallet_journal_entries_v2 e
  where e.idempotency_key_normalized = v_key;

  if v_existing_entry.id is not null then
    if v_existing_entry.subject_user_id <> p_user_id
       or v_existing_entry.event_type <> 'ledger.consumption'
       or v_existing_entry.external_reference <> v_reference then
      raise exception 'WALLET_CONSUMPTION_IDEMPOTENCY_CONFLICT';
    end if;

    select p.amount_cents into v_existing_delta
    from public.wallet_journal_postings_v2 p
    join public.wallet_accounts_v2 a on a.id = p.account_id
    where p.entry_id = v_existing_entry.id
      and a.user_id = p_user_id
      and a.account_kind = 'user_available';

    if v_existing_delta <> -p_amount_cents then
      raise exception 'WALLET_CONSUMPTION_IDEMPOTENCY_CONFLICT';
    end if;

    return jsonb_build_object(
      'journalEntryId', v_existing_entry.id,
      'debitedCents', p_amount_cents,
      'balanceCents', public._wallet_ledger_balance_cents(p_user_id),
      'balanceAuthority', 'ctg_ledger_v2',
      'idempotentReplay', true
    );
  end if;

  if v_wallet.id is null then raise exception 'WALLET_CONSUMPTION_WALLET_NOT_FOUND'; end if;
  if v_wallet.currency <> 'COP' then raise exception 'WALLET_CONSUMPTION_CURRENCY_INVALID'; end if;

  select a.id into v_user_account_id
  from public.wallet_accounts_v2 a
  where a.user_id = p_user_id
    and a.account_kind = 'user_available'
    and a.currency = 'COP'
    and a.status = 'active';

  select a.id into v_consumption_account_id
  from public.wallet_accounts_v2 a
  where a.user_id is null
    and a.account_code = 'COP_ECOSYSTEM_CONSUMPTION'
    and a.currency = 'COP'
    and a.status = 'active';

  if v_user_account_id is null or v_consumption_account_id is null then
    raise exception 'WALLET_CONSUMPTION_LEDGER_ACCOUNT_MISSING';
  end if;

  v_balance_before := public._wallet_ledger_balance_cents(p_user_id);
  if v_wallet.balance_cents <> v_balance_before then
    raise exception 'WALLET_CONSUMPTION_COMPATIBILITY_CACHE_DRIFT';
  end if;
  if v_balance_before < p_amount_cents then
    raise exception 'WALLET_COP_INSUFFICIENT_FUNDS';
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
    external_reference,
    occurred_at,
    posted_at,
    metadata
  ) values (
    v_entry_id,
    p_user_id,
    'ledger.consumption',
    'posted',
    'COP',
    v_key,
    'ecosystem_purchase',
    v_reference,
    clock_timestamp(),
    clock_timestamp(),
    jsonb_build_object(
      'authoritative', true,
      'description', nullif(btrim(coalesce(p_description, '')), ''),
      'amountCents', p_amount_cents
    )
  );

  insert into public.wallet_journal_postings_v2(entry_id, account_id, amount_cents, memo)
  values
    (v_entry_id, v_user_account_id, -p_amount_cents, 'Saldo CTG ecosystem consumption'),
    (v_entry_id, v_consumption_account_id, p_amount_cents, 'CTG ecosystem consumption clearing');

  perform public._wallet_ledger_assert_balanced(v_entry_id);

  insert into public.wallet_transaction_references_v2(
    subject_user_id,
    journal_entry_id,
    authority,
    reference_kind,
    reference_value
  ) values (
    p_user_id,
    v_entry_id,
    'ctg-ledger',
    'ecosystem_purchase',
    v_reference
  );

  v_balance_after := v_balance_before - p_amount_cents;

  update public.wallets
  set balance_cents = v_balance_after,
      updated_at = now()
  where id = v_wallet.id;

  if public._wallet_ledger_balance_cents(p_user_id) <> v_balance_after then
    raise exception 'WALLET_CONSUMPTION_LEDGER_POSTING_MISMATCH';
  end if;

  return jsonb_build_object(
    'journalEntryId', v_entry_id,
    'debitedCents', p_amount_cents,
    'balanceCents', v_balance_after,
    'balanceAuthority', 'ctg_ledger_v2',
    'idempotentReplay', false
  );
end;
$$;

revoke all on function public.consume_wallet_cop_balance_server(uuid,bigint,text,text,text)
  from public, anon, authenticated, service_role;
grant execute on function public.consume_wallet_cop_balance_server(uuid,bigint,text,text,text)
  to service_role;
