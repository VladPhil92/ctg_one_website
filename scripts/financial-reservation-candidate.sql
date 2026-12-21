-- F02B.1–F02B.2 SQL candidate: ONLY disposable isolated CI database. Not a migration.
-- Synthetic evidence is not a provider authorization. No API role can execute this.
\set ON_ERROR_STOP on
begin;
do $guard$
begin
  if current_setting('ctg.financial_test_target', true) is distinct from 'local-ephemeral-supabase'
      or current_database() <> 'postgres' then
    raise exception 'FINANCIAL_TEST_TARGET_REQUIRED';
  end if;
end $guard$;
create schema ctg_financial_test;
revoke all on schema ctg_financial_test from public, anon, authenticated, service_role;
create table ctg_financial_test.holds (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  rail text not null check (rail in ('card','cop_transfer','mutuo')),
  request_key text not null,
  amount_cents bigint not null check (amount_cents > 0),
  expires_at timestamptz not null,
  state text not null check (state in ('reserved','submitted','captured','cancelled','expired','partially_captured_closed')),
  advanced_settlement boolean not null default false,
  available_account uuid not null references public.wallet_accounts_v2(id),
  pending_account uuid not null references public.wallet_accounts_v2(id),
  unique(owner_id,rail,request_key)
);
create table ctg_financial_test.events (
  event_id uuid primary key default gen_random_uuid(),
  hold_id uuid not null references ctg_financial_test.holds(id),
  action text not null check (action in ('reserve','submit','capture','cancel','expire','partial_capture','remainder_release','refund')),
  journal_id uuid unique references public.wallet_journal_entries_v2(id),
  provider text,
  program text,
  evidence text,
  amount_cents bigint check (amount_cents > 0),
  original_event_id uuid references ctg_financial_test.events(event_id),
  unique(provider,program,evidence),
  check ((provider is null and program is null and evidence is null)
      or (provider is not null and program is not null and evidence is not null)),
  check ((action = 'submit') = (journal_id is null)),
  check ((action in ('partial_capture','remainder_release','refund')) = (amount_cents is not null)),
  check ((action = 'refund') = (original_event_id is not null)),
  check (action not in ('partial_capture','remainder_release','refund') or evidence is not null)
);
create unique index holds_single_legacy_action on ctg_financial_test.events(hold_id,action)
  where action in ('reserve','submit','capture','cancel','expire');
revoke all on all tables in schema ctg_financial_test from public, anon, authenticated, service_role;
-- A synthetic clearing account; never reuse external clearing for unverified settlement.
insert into public.wallet_accounts_v2(user_id,account_code,account_kind,currency)
values (null,'COP_TEST_HOLD_CLEARING','system_clearing','COP');

create function ctg_financial_test.post_delta(p_hold uuid,p_owner uuid,p_action text,
    p_from uuid,p_to uuid,p_amount bigint,p_event_id uuid default null) returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into public.wallet_journal_entries_v2
    (id,subject_user_id,event_type,status,currency,idempotency_key,source_type,source_id,occurred_at,posted_at,metadata)
  values (v_id,p_owner,'ledger.test_hold_'||p_action,'posted','COP',
    'test.hold:'||p_hold::text||':'||p_action||coalesce(':'||p_event_id::text,''),'financial_test',p_hold,clock_timestamp(),clock_timestamp(),
    jsonb_build_object('authoritative',true,'testOnly',true));
  insert into public.wallet_journal_postings_v2(entry_id,account_id,amount_cents)
    values(v_id,p_from,-p_amount),(v_id,p_to,p_amount);
  perform public._wallet_ledger_assert_balanced(v_id);
  return v_id;
end $$;
create function ctg_financial_test.pending_balance(p_account uuid) returns bigint
language sql stable set search_path = '' as $$
  select coalesce(sum(p.amount_cents),0)::bigint
  from public.wallet_journal_postings_v2 p join public.wallet_journal_entries_v2 e on e.id=p.entry_id
  where p.account_id=p_account and e.status='posted' and e.metadata->>'authoritative'='true';
$$;

create function ctg_financial_test.reserve(p_owner uuid,p_rail text,p_key text,p_amount bigint,p_expiry timestamptz)
returns uuid language plpgsql set search_path = '' as $$
declare
  w public.wallets%rowtype;
  h ctg_financial_test.holds%rowtype;
  a uuid; b uuid; j uuid; n bigint;
begin
  if p_owner is null or p_rail is null or p_rail not in ('card','cop_transfer','mutuo')
      or p_key is null or p_key !~ '^[a-z0-9_.:-]{8,100}$'
      or p_amount is null or p_amount<=0 or p_expiry is null or not isfinite(p_expiry) then
    raise exception 'HOLD_INVALID';
  end if;
  -- Same serialization point as consume_wallet_cop_balance_server.
  select * into w from public.wallets where user_id=p_owner and currency='COP' for update;
  if not found then raise exception 'HOLD_WALLET_MISSING'; end if;
  -- Replay after lock, before funding or expiry checks.
  select * into h from ctg_financial_test.holds where owner_id=p_owner and rail=p_rail and request_key=p_key;
  if found then
    if h.amount_cents<>p_amount or h.expires_at<>p_expiry then raise exception 'HOLD_REPLAY_CONFLICT'; end if;
    return h.id;
  end if;
  if p_expiry<=clock_timestamp() then raise exception 'HOLD_EXPIRED'; end if;
  select id into a from public.wallet_accounts_v2 where user_id=p_owner and account_kind='user_available'
      and currency='COP' and status='active' for update;
  if a is null then raise exception 'HOLD_ACCOUNT_INACTIVE'; end if;
  -- Dedicated pending account for this isolated proof, not a second spendable balance.
  insert into public.wallet_accounts_v2(user_id,account_code,account_kind,currency)
    values(p_owner,'COP_TEST_PENDING','user_pending','COP') on conflict do nothing;
  select id into b from public.wallet_accounts_v2 where user_id=p_owner and account_code='COP_TEST_PENDING'
    and account_kind='user_pending' and currency='COP' and status='active' for update;
  if b is null then raise exception 'HOLD_ACCOUNT_INACTIVE'; end if;
  n:=public._wallet_ledger_balance_cents(p_owner);
  if n<>w.balance_cents then raise exception 'HOLD_CACHE_DRIFT'; end if;
  if n<p_amount then raise exception 'HOLD_INSUFFICIENT'; end if;
  if ctg_financial_test.pending_balance(b)<0 then raise exception 'HOLD_PENDING_NEGATIVE'; end if;
  insert into ctg_financial_test.holds(owner_id,rail,request_key,amount_cents,expires_at,state,available_account,pending_account)
    values(p_owner,p_rail,p_key,p_amount,p_expiry,'reserved',a,b) returning * into h;
  j:=ctg_financial_test.post_delta(h.id,p_owner,'reserve',a,b,p_amount);
  insert into ctg_financial_test.events(hold_id,action,journal_id) values(h.id,'reserve',j);
  update public.wallets set balance_cents=n-p_amount,updated_at=now() where id=w.id;
  if public._wallet_ledger_balance_cents(p_owner)<>n-p_amount then raise exception 'HOLD_POSTING_MISMATCH'; end if;
  return h.id;
end $$;

create function ctg_financial_test.transition(p_owner uuid,p_hold uuid,p_action text,
    p_provider text default null,p_program text default null,p_evidence text default null)
returns uuid language plpgsql set search_path = '' as $$
declare
  w public.wallets%rowtype; h ctg_financial_test.holds%rowtype; e ctg_financial_test.events%rowtype;
  j uuid; dest uuid; n bigint; expected bigint; next_state text;
begin
  if p_action is null or p_action not in ('submit','capture','cancel','expire') then raise exception 'HOLD_ACTION_INVALID'; end if;
  if not ((p_provider is null and p_program is null and p_evidence is null)
      or (p_provider is not null and p_program is not null and p_evidence is not null
          and p_provider ~ '^[a-z0-9_-]{1,64}$' and p_program ~ '^[a-z0-9_-]{1,64}$'
          and p_evidence ~ '^[a-z0-9_.:-]{1,128}$')) then raise exception 'HOLD_EVIDENCE_INVALID'; end if;
  select * into w from public.wallets where user_id=p_owner and currency='COP' for update;
  if not found then raise exception 'HOLD_WALLET_MISSING'; end if;
  select * into h from ctg_financial_test.holds where id=p_hold and owner_id=p_owner for update;
  if not found then raise exception 'HOLD_NOT_FOUND'; end if;
  select * into e from ctg_financial_test.events where hold_id=p_hold and action=p_action;
  if found then
    if (e.provider,e.program,e.evidence) is distinct from (p_provider,p_program,p_evidence) then
      raise exception 'HOLD_REPLAY_CONFLICT';
    end if;
    return h.id;
  end if;
  if h.advanced_settlement then raise exception 'HOLD_ADVANCED_SETTLEMENT_ONLY'; end if;
  if h.state not in ('reserved','submitted') then raise exception 'HOLD_TERMINAL'; end if;
  if p_action='submit' then
    if h.state<>'reserved' or h.expires_at<=clock_timestamp() or p_evidence is not null then raise exception 'HOLD_SUBMIT_INVALID'; end if;
    next_state:='submitted';
  elsif p_action='capture' then
    if h.state<>'submitted' or p_evidence is null then raise exception 'HOLD_CAPTURE_INVALID'; end if;
    next_state:='captured';
  elsif p_action='expire' then
    if h.state<>'reserved' or h.expires_at>clock_timestamp() or p_evidence is not null then raise exception 'HOLD_EXPIRY_INVALID'; end if;
    next_state:='expired';
  else
    if (h.state='submitted') <> (p_evidence is not null) then raise exception 'HOLD_CANCEL_EVIDENCE_INVALID'; end if;
    next_state:='cancelled';
  end if;
  perform 1 from public.wallet_accounts_v2 where id=h.available_account and user_id=p_owner
    and account_kind='user_available' and currency='COP' and status='active' for update;
  if not found then raise exception 'HOLD_ACCOUNT_INACTIVE'; end if;
  perform 1 from public.wallet_accounts_v2 where id=h.pending_account and user_id=p_owner
    and account_kind='user_pending' and currency='COP' and status='active' for update;
  if not found then raise exception 'HOLD_ACCOUNT_INACTIVE'; end if;
  n:=public._wallet_ledger_balance_cents(p_owner); expected:=n;
  if n<>w.balance_cents then raise exception 'HOLD_CACHE_DRIFT'; end if;
  if ctg_financial_test.pending_balance(h.pending_account)<h.amount_cents then raise exception 'HOLD_PENDING_INSUFFICIENT'; end if;
  if p_action<>'submit' then
    if p_action='capture' then
      select id into dest from public.wallet_accounts_v2 where user_id is null and account_code='COP_TEST_HOLD_CLEARING'
        and status='active' and currency='COP';
    else
      dest:=h.available_account; expected:=n+h.amount_cents;
    end if;
    if dest is null then raise exception 'HOLD_CLEARING_MISSING'; end if;
    j:=ctg_financial_test.post_delta(h.id,p_owner,p_action,h.pending_account,dest,h.amount_cents);
    update public.wallets set balance_cents=expected,updated_at=now() where id=w.id;
  end if;
  -- Global event uniqueness is enforced by the DB, including across wallets.
  insert into ctg_financial_test.events(hold_id,action,journal_id,provider,program,evidence)
    values(h.id,p_action,j,p_provider,p_program,p_evidence);
  update ctg_financial_test.holds set state=next_state where id=h.id;
  if public._wallet_ledger_balance_cents(p_owner)<>expected
      or ctg_financial_test.pending_balance(h.pending_account)<0 then raise exception 'HOLD_POSTING_MISMATCH'; end if;
  return h.id;
end $$;

-- Advanced card settlement: amounts come from event history, not an independently
-- mutable balance. Only this sandbox routine may handle advanced holds.
-- One globally unique provider/program/evidence identity for *all* operations.
create function ctg_financial_test.settle_card(p_owner uuid,p_hold uuid,p_action text,
    p_amount bigint,p_provider text,p_program text,p_evidence text,p_original_event uuid default null)
returns uuid language plpgsql set search_path = '' as $
declare
  w public.wallets%rowtype; h ctg_financial_test.holds%rowtype; prior ctg_financial_test.events%rowtype;
  original ctg_financial_test.events%rowtype;
  e_id uuid := gen_random_uuid(); j uuid; clearing uuid;
  captured bigint; released bigint; refunded bigint; remaining bigint; original_refunded bigint;
  before_available bigint; expected_available bigint; before_pending bigint; expected_pending bigint; owner_pending bigint;
  next_state text;
begin
  if p_action is null or p_action not in ('partial_capture','remainder_release','refund')
      or p_amount is null or p_amount<=0
      or p_provider is null or p_provider !~ '^[a-z0-9_-]{1,64} ctg_financial_test from public, anon, authenticated, service_role;
commit;

      or p_program is null or p_program !~ '^[a-z0-9_-]{1,64} ctg_financial_test from public, anon, authenticated, service_role;
commit;

      or p_evidence is null or p_evidence !~ '^[a-z0-9_.:-]{1,128} ctg_financial_test from public, anon, authenticated, service_role;
commit;

      or ((p_action='refund') <> (p_original_event is not null)) then
    raise exception 'SETTLEMENT_INVALID';
  end if;
  select * into w from public.wallets where user_id=p_owner and currency='COP' for update;
  if not found then raise exception 'HOLD_WALLET_MISSING'; end if;
  select * into h from ctg_financial_test.holds where id=p_hold and owner_id=p_owner for update;
  if not found then raise exception 'HOLD_NOT_FOUND'; end if;
  if h.rail<>'card' then raise exception 'SETTLEMENT_CARD_ONLY'; end if;
  -- Replay under wallet lock even after closure; scopes cannot be reused.
  select * into prior from ctg_financial_test.events
    where provider=p_provider and program=p_program and evidence=p_evidence;
  if found then
    if prior.hold_id<>h.id or prior.action<>p_action or prior.amount_cents is distinct from p_amount
        or prior.original_event_id is distinct from p_original_event then
      raise exception 'SETTLEMENT_EVENT_CONFLICT';
    end if;
    return prior.event_id;
  end if;
  if exists(select 1 from ctg_financial_test.events where hold_id=h.id
    and action in ('partial_capture','remainder_release','refund')
    and (provider,program) is distinct from (p_provider,p_program)) then
    raise exception 'SETTLEMENT_PROGRAM_CONFLICT';
  end if;
  select coalesce(sum(amount_cents) filter(where action='partial_capture'),0)::bigint,
    coalesce(sum(amount_cents) filter(where action='remainder_release'),0)::bigint,
    coalesce(sum(amount_cents) filter(where action='refund'),0)::bigint
    into captured,released,refunded from ctg_financial_test.events where hold_id=h.id;
  remaining:=h.amount_cents-captured-released;
  if remaining<0 or refunded>captured then raise exception 'SETTLEMENT_HOLD_DRIFT'; end if;
  next_state:=h.state;
  if p_action='refund' then
    if not h.advanced_settlement or h.state not in ('captured','partially_captured_closed') or remaining<>0 then
      raise exception 'SETTLEMENT_REFUND_NOT_CLOSED';
    end if;
    select * into original from ctg_financial_test.events where event_id=p_original_event
      and hold_id=h.id and action='partial_capture' and provider=p_provider and program=p_program;
    if not found then raise exception 'SETTLEMENT_ORIGINAL_MISSING'; end if;
    select coalesce(sum(amount_cents),0)::bigint into original_refunded from ctg_financial_test.events
      where action='refund' and original_event_id=original.event_id;
    if p_amount>original.amount_cents-original_refunded then raise exception 'SETTLEMENT_REFUND_EXCEEDS_CAPTURE'; end if;
  else
    if h.state<>'submitted' then raise exception 'SETTLEMENT_HOLD_NOT_SUBMITTED'; end if;
    if p_amount>remaining then raise exception 'SETTLEMENT_EXCEEDS_REMAINING'; end if;
    if p_action='remainder_release' then
      if p_amount<>remaining then raise exception 'SETTLEMENT_RELEASE_MUST_CLOSE'; end if;
      next_state:=case when captured=0 then 'cancelled' else 'partially_captured_closed' end;
    elsif p_amount=remaining then next_state:='captured'; end if;
  end if;
  perform 1 from public.wallet_accounts_v2 where id=h.available_account and user_id=p_owner
    and account_kind='user_available' and currency='COP' and status='active' for update;
  if not found then raise exception 'HOLD_ACCOUNT_INACTIVE'; end if;
  perform 1 from public.wallet_accounts_v2 where id=h.pending_account and user_id=p_owner
    and account_kind='user_pending' and currency='COP' and status='active' for update;
  if not found then raise exception 'HOLD_ACCOUNT_INACTIVE'; end if;
  select id into clearing from public.wallet_accounts_v2 where user_id is null
    and account_code='COP_TEST_HOLD_CLEARING' and currency='COP' and status='active';
  if clearing is null then raise exception 'HOLD_CLEARING_MISSING'; end if;
  before_available:=public._wallet_ledger_balance_cents(p_owner);
  before_pending:=ctg_financial_test.pending_balance(h.pending_account);
  select coalesce(sum(hh.amount_cents-coalesce(m.moved,0)),0)::bigint into owner_pending
    from ctg_financial_test.holds hh
    left join lateral (
      select sum(ev.amount_cents) as moved from ctg_financial_test.events ev
        where ev.hold_id=hh.id and ev.action in ('partial_capture','remainder_release')
    ) m on true
    where hh.pending_account=h.pending_account and hh.state in ('reserved','submitted');
  if before_available<>w.balance_cents or before_available<0 or before_pending<>owner_pending
      or before_pending<remaining then
    raise exception 'SETTLEMENT_BALANCE_DRIFT';
  end if;
  expected_available:=before_available; expected_pending:=before_pending;
  if p_action='partial_capture' then
    j:=ctg_financial_test.post_delta(h.id,p_owner,p_action,h.pending_account,clearing,p_amount,e_id);
    expected_pending:=before_pending-p_amount;
  elsif p_action='remainder_release' then
    j:=ctg_financial_test.post_delta(h.id,p_owner,p_action,h.pending_account,h.available_account,p_amount,e_id);
    expected_available:=before_available+p_amount; expected_pending:=before_pending-p_amount;
  else
    j:=ctg_financial_test.post_delta(h.id,p_owner,p_action,clearing,h.available_account,p_amount,e_id);
    expected_available:=before_available+p_amount;
  end if;
  -- A concurrent event from a different owner can collide here; PostgreSQL
  -- rolls back the entire losing call, including journal and cache changes.
  insert into ctg_financial_test.events(event_id,hold_id,action,journal_id,provider,program,evidence,amount_cents,original_event_id)
    values(e_id,h.id,p_action,j,p_provider,p_program,p_evidence,p_amount,p_original_event);
  update ctg_financial_test.holds set advanced_settlement=true,state=next_state where id=h.id;
  update public.wallets set balance_cents=expected_available,updated_at=now() where id=w.id;
  if public._wallet_ledger_balance_cents(p_owner)<>expected_available or expected_available<0
      or ctg_financial_test.pending_balance(h.pending_account)<>expected_pending or expected_pending<0 then
    raise exception 'SETTLEMENT_POSTING_MISMATCH';
  end if;
  return e_id;
end $;

revoke all on all functions in schema ctg_financial_test from public, anon, authenticated, service_role;
commit;
