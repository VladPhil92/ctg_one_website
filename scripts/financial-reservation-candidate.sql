-- F02B.1 SQL candidate: ONLY disposable isolated CI database. Not a migration.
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
  state text not null check (state in ('reserved','submitted','captured','cancelled','expired')),
  available_account uuid not null references public.wallet_accounts_v2(id),
  pending_account uuid not null references public.wallet_accounts_v2(id),
  unique(owner_id,rail,request_key)
);
create table ctg_financial_test.events (
  hold_id uuid not null references ctg_financial_test.holds(id),
  action text not null check (action in ('reserve','submit','capture','cancel','expire')),
  journal_id uuid unique references public.wallet_journal_entries_v2(id),
  provider text,
  program text,
  evidence text,
  primary key(hold_id,action),
  unique(provider,program,evidence),
  check ((provider is null and program is null and evidence is null)
      or (provider is not null and program is not null and evidence is not null)),
  check ((action = 'submit') = (journal_id is null))
);
revoke all on all tables in schema ctg_financial_test from public, anon, authenticated, service_role;
-- A synthetic clearing account; never reuse external clearing for unverified settlement.
insert into public.wallet_accounts_v2(user_id,account_code,account_kind,currency)
values (null,'COP_TEST_HOLD_CLEARING','system_clearing','COP');

create function ctg_financial_test.post_delta(p_hold uuid,p_owner uuid,p_action text,
    p_from uuid,p_to uuid,p_amount bigint) returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into public.wallet_journal_entries_v2
    (id,subject_user_id,event_type,status,currency,idempotency_key,source_type,source_id,occurred_at,posted_at,metadata)
  values (v_id,p_owner,'ledger.test_hold_'||p_action,'posted','COP',
    'test.hold:'||p_hold::text||':'||p_action,'financial_test',p_hold,clock_timestamp(),clock_timestamp(),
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
revoke all on all functions in schema ctg_financial_test from public, anon, authenticated, service_role;
commit;
