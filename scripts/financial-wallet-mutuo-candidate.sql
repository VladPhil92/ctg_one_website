-- ISOLATED CANDIDATE — Financial plan phase 03 (mutuo paid from the Wallet). NOT a migration, NOT deployable.
-- Runs only on a disposable database after all migrations (needs the 0188 hold registry and 0176 mutuo helpers).
-- Legal review of eligibility, contract, modality and rate is still required; nothing here is approved for real money.
-- All provider evidence is SYNTHETIC: a real version needs signed evidence from a chosen financial partner.
\set ON_ERROR_STOP on
do $g$ begin
  if current_setting('ctg.financial_test_target', true) is distinct from 'local-ephemeral-supabase' then
    raise exception 'FINANCIAL_TEST_TARGET_REQUIRED';
  end if;
end $g$;

create schema sbx_mutuo;
revoke all on schema sbx_mutuo from public;
grant usage on schema sbx_mutuo to service_role;

create table sbx_mutuo.requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  request_key text not null,
  amount_cents bigint not null check (amount_cents between 10000000 and 10000000000 and amount_cents % 100 = 0),
  term_months integer not null check (term_months in (12, 24, 36)),
  consent_sha256 text not null check (consent_sha256 ~ '^[0-9a-f]{64}$'),
  borrower_ref text not null check (borrower_ref ~ '^[a-z0-9_.:-]{3,64}$'),
  hold_id uuid not null unique references public.wallet_fund_holds_v2(id) on delete restrict,
  state text not null default 'reserved' check (state in ('reserved', 'in_transfer', 'active', 'completed', 'cancelled', 'expired')),
  created_at timestamptz not null default now(),
  unique (owner_id, request_key)
);
create table sbx_mutuo.installments (
  request_id uuid not null references sbx_mutuo.requests(id) on delete restrict,
  month_no integer not null,
  interest_cents bigint not null check (interest_cents >= 0),
  principal_cents bigint not null check (principal_cents >= 0),
  paid_receipt_id uuid,
  primary key (request_id, month_no)
);
create table sbx_mutuo.receipts (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references sbx_mutuo.requests(id) on delete restrict,
  provider text not null check (provider ~ '^[a-z0-9_-]{1,64}$'),
  program text not null check (program ~ '^[a-z0-9_-]{1,64}$'),
  event_ref text not null check (event_ref ~ '^[a-z0-9_.:-]{1,128}$'),
  payer_ref text not null,
  amount_cents bigint not null check (amount_cents > 0),
  created_at timestamptz not null default now(),
  unique (provider, program, event_ref)
);

insert into public.wallet_accounts_v2(user_id, account_code, account_kind, currency)
values (null, 'COP_SBX_MUTUO_RECEIPTS', 'system_clearing', 'COP');

-- Wallet row first, then the request: same serialization point as holds (0188) and consumption (0184).
create function sbx_mutuo._lock(p_owner uuid, p_request uuid) returns sbx_mutuo.requests
language plpgsql security definer set search_path = '' as $$
declare r sbx_mutuo.requests;
begin
  perform 1 from public.wallets where user_id = p_owner and currency = 'COP' for update;
  if not found then raise exception 'MUTUO_WALLET_MISSING'; end if;
  select * into r from sbx_mutuo.requests where id = p_request and owner_id = p_owner for update;
  if not found then raise exception 'MUTUO_NOT_FOUND'; end if;
  return r;
end $$;

-- Durable request + consent + reservation, in one transaction.
create function sbx_mutuo.request(p_owner uuid, p_key text, p_amount bigint, p_term integer, p_consent text, p_borrower text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r sbx_mutuo.requests; v_hold uuid; v_id uuid;
begin
  perform 1 from public.wallets where user_id = p_owner and currency = 'COP' for update;
  if not found then raise exception 'MUTUO_WALLET_MISSING'; end if;
  select * into r from sbx_mutuo.requests where owner_id = p_owner and request_key = p_key;
  if found then
    if (r.amount_cents, r.term_months, r.consent_sha256, r.borrower_ref) is distinct from (p_amount, p_term, p_consent, p_borrower) then
      raise exception 'MUTUO_REPLAY_CONFLICT';
    end if;
    return jsonb_build_object('id', r.id, 'state', r.state, 'idempotentReplay', true);
  end if;
  if not exists (select 1 from public.profiles where id = p_owner and kyc_status = 'verified') then raise exception 'MUTUO_KYC_REQUIRED'; end if;
  v_hold := (public.reserve_wallet_funds_server(p_owner, 'mutuo', p_key, p_amount, clock_timestamp() + interval '48 hours') ->> 'holdId')::uuid;
  insert into sbx_mutuo.requests(owner_id, request_key, amount_cents, term_months, consent_sha256, borrower_ref, hold_id)
    values (p_owner, p_key, p_amount, p_term, p_consent, p_borrower, v_hold) returning id into v_id;
  return jsonb_build_object('id', v_id, 'state', 'reserved', 'idempotentReplay', false);
end $$;

-- submit: the transfer to the borrower is in flight. cancel/expire: release before that.
create function sbx_mutuo.advance(p_owner uuid, p_request uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r sbx_mutuo.requests; v_next text;
begin
  r := sbx_mutuo._lock(p_owner, p_request);
  v_next := case p_action when 'submit' then 'in_transfer' when 'cancel' then 'cancelled' when 'expire' then 'expired' end;
  if v_next is null then raise exception 'MUTUO_ACTION_INVALID'; end if;
  if r.state = v_next then return jsonb_build_object('id', r.id, 'state', r.state, 'idempotentReplay', true); end if;
  if r.state <> 'reserved' then raise exception 'MUTUO_STATE_INVALID'; end if;
  perform public.transition_wallet_fund_hold_server(p_owner, r.hold_id, p_action);
  update sbx_mutuo.requests set state = v_next where id = r.id;
  return jsonb_build_object('id', r.id, 'state', v_next, 'idempotentReplay', false);
end $$;

-- Verified transfer failure: the only way to release money already in flight.
create function sbx_mutuo.transfer_failed(p_owner uuid, p_request uuid, p_provider text, p_program text, p_event text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r sbx_mutuo.requests;
begin
  r := sbx_mutuo._lock(p_owner, p_request);
  if r.state not in ('in_transfer', 'cancelled') then raise exception 'MUTUO_STATE_INVALID'; end if;
  perform public.transition_wallet_fund_hold_server(p_owner, r.hold_id, 'cancel', p_provider, p_program, p_event);
  update sbx_mutuo.requests set state = 'cancelled' where id = r.id;
  return jsonb_build_object('id', r.id, 'state', 'cancelled');
end $$;

-- Activation only on evidence that the exact amount reached the named borrower. Idempotent.
create function sbx_mutuo.activate(p_owner uuid, p_request uuid, p_provider text, p_program text, p_event text, p_amount bigint, p_beneficiary text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r sbx_mutuo.requests; v_balance bigint; v_each bigint; v_principal bigint; m integer; v_replay boolean;
begin
  r := sbx_mutuo._lock(p_owner, p_request);
  if r.state not in ('in_transfer', 'active', 'completed') then raise exception 'MUTUO_STATE_INVALID'; end if;
  if p_amount is distinct from r.amount_cents then raise exception 'MUTUO_AMOUNT_MISMATCH'; end if;
  if p_beneficiary is distinct from r.borrower_ref then raise exception 'MUTUO_BENEFICIARY_MISMATCH'; end if;
  v_replay := (public.transition_wallet_fund_hold_server(p_owner, r.hold_id, 'capture', p_provider, p_program, p_event) ->> 'idempotentReplay')::boolean;
  if v_replay then return jsonb_build_object('id', r.id, 'state', r.state, 'idempotentReplay', true); end if;
  -- Same schedule rule and rounding as the bank-funded mutuo (0176), computed in whole pesos.
  v_balance := r.amount_cents / 100; v_each := v_balance / 3;
  for m in 1..r.term_months loop
    v_principal := case when m < r.term_months - 2 then 0 when m = r.term_months then v_balance else v_each end;
    insert into sbx_mutuo.installments(request_id, month_no, interest_cents, principal_cents)
      values (r.id, m, public._pisao_monthly_interest(v_balance) * 100, v_principal * 100);
    v_balance := v_balance - v_principal;
  end loop;
  if v_balance <> 0 then raise exception 'MUTUO_SCHEDULE_INVARIANT'; end if;
  update sbx_mutuo.requests set state = 'active' where id = r.id;
  return jsonb_build_object('id', r.id, 'state', 'active', 'idempotentReplay', false);
end $$;

-- A verified receipt from the borrower is stored, then allocated to whole installments in order. Only allocated
-- money is credited to the Wallet; any remainder waits for the next receipt. Nobody can "mark as paid".
create function sbx_mutuo.receive(p_owner uuid, p_request uuid, p_provider text, p_program text, p_event text, p_payer text, p_amount bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r sbx_mutuo.requests; e sbx_mutuo.receipts; i sbx_mutuo.installments;
  v_free bigint; v_total bigint := 0; v_due bigint; v_entry uuid; v_from uuid; v_to uuid; v_n bigint;
begin
  r := sbx_mutuo._lock(p_owner, p_request);
  select * into e from sbx_mutuo.receipts where provider = p_provider and program = p_program and event_ref = p_event;
  if found then
    if (e.request_id, e.payer_ref, e.amount_cents) is distinct from (r.id, p_payer, p_amount) then raise exception 'MUTUO_REPLAY_CONFLICT'; end if;
    return jsonb_build_object('receiptId', e.id, 'idempotentReplay', true);
  end if;
  if r.state <> 'active' then raise exception 'MUTUO_STATE_INVALID'; end if;
  if p_payer is distinct from r.borrower_ref then raise exception 'MUTUO_PAYER_MISMATCH'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'MUTUO_AMOUNT_INVALID'; end if;
  if p_amount + coalesce((select sum(amount_cents) from sbx_mutuo.receipts where request_id = r.id), 0)
     > (select sum(interest_cents + principal_cents) from sbx_mutuo.installments where request_id = r.id) then
    raise exception 'MUTUO_RECEIPT_EXCEEDS_SCHEDULE';
  end if;
  insert into sbx_mutuo.receipts(request_id, provider, program, event_ref, payer_ref, amount_cents)
    values (r.id, p_provider, p_program, p_event, p_payer, p_amount) returning * into e;
  v_free := (select sum(amount_cents) from sbx_mutuo.receipts where request_id = r.id)
          - coalesce((select sum(interest_cents + principal_cents) from sbx_mutuo.installments
                      where request_id = r.id and paid_receipt_id is not null), 0);
  for i in select * from sbx_mutuo.installments where request_id = r.id and paid_receipt_id is null order by month_no loop
    v_due := i.interest_cents + i.principal_cents;
    exit when v_due > v_free;
    update sbx_mutuo.installments set paid_receipt_id = e.id where request_id = r.id and month_no = i.month_no;
    v_free := v_free - v_due; v_total := v_total + v_due;
  end loop;
  if v_total > 0 then
    select id into v_from from public.wallet_accounts_v2 where user_id is null and account_code = 'COP_SBX_MUTUO_RECEIPTS';
    select id into v_to from public.wallet_accounts_v2
      where user_id = p_owner and account_kind = 'user_available' and currency = 'COP' and status = 'active' for update;
    if v_to is null then raise exception 'MUTUO_ACCOUNT_INACTIVE'; end if;
    v_n := public._wallet_ledger_balance_cents(p_owner);
    if v_n <> (select balance_cents from public.wallets where user_id = p_owner and currency = 'COP') then raise exception 'MUTUO_CACHE_DRIFT'; end if;
    v_entry := gen_random_uuid();
    insert into public.wallet_journal_entries_v2(id, subject_user_id, event_type, status, currency, idempotency_key, source_type, source_id, occurred_at, posted_at, metadata)
      values (v_entry, p_owner, 'ledger.sbx_mutuo_payout', 'posted', 'COP', 'sbx.mutuo.payout:' || e.id::text,
              'sbx_mutuo_receipt', e.id, clock_timestamp(), clock_timestamp(), jsonb_build_object('authoritative', true, 'synthetic', true));
    insert into public.wallet_journal_postings_v2(entry_id, account_id, amount_cents) values (v_entry, v_from, -v_total), (v_entry, v_to, v_total);
    perform public._wallet_ledger_assert_balanced(v_entry);
    update public.wallets set balance_cents = v_n + v_total, updated_at = now() where user_id = p_owner and currency = 'COP';
  end if;
  if not exists (select 1 from sbx_mutuo.installments where request_id = r.id and paid_receipt_id is null) then
    update sbx_mutuo.requests set state = 'completed' where id = r.id;
  end if;
  return jsonb_build_object('receiptId', e.id, 'creditedCents', v_total, 'unallocatedCents', v_free, 'idempotentReplay', false);
end $$;

revoke all on all tables in schema sbx_mutuo from public, anon, authenticated, service_role;
revoke all on all functions in schema sbx_mutuo from public, anon, authenticated, service_role;
grant execute on function sbx_mutuo.request(uuid, text, bigint, integer, text, text), sbx_mutuo.advance(uuid, uuid, text),
  sbx_mutuo.transfer_failed(uuid, uuid, text, text, text), sbx_mutuo.activate(uuid, uuid, text, text, text, bigint, text),
  sbx_mutuo.receive(uuid, uuid, text, text, text, text, bigint) to service_role;
