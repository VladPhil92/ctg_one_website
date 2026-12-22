-- 0188: Wallet fund-hold registry (Financial plan phase 02B, production form of the CI-only candidate in
-- scripts/financial-reservation-candidate.sql).
--
-- What this adds: a registry of holds over Saldo CTG (COP) plus server-only functions to reserve, submit, capture,
-- cancel and expire a hold. Every state change posts a balanced entry in the canonical ledger (0086), moving cents
-- user_available -> user_pending (reserve), user_pending -> user_available (cancel/expire) or
-- user_pending -> COP_FUND_HOLD_CLEARING (capture), and keeps the wallets compatibility cache equal to the ledger.
--
-- What this does NOT do: no card issuer, no partner, no provider settlement, no partial capture/refund, no caller in
-- the application, no grant to anon/authenticated. Creating a hold is additionally blocked by a database kill switch
-- (wallet_fund_hold_gate_v2.enabled = false) that this migration never turns on. No existing data changes.

-- 1. Kill switch (single row, fail-closed). Only reserve is gated; transitions stay available to close existing holds.
create table public.wallet_fund_hold_gate_v2 (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.wallet_fund_hold_gate_v2 default values;
alter table public.wallet_fund_hold_gate_v2 enable row level security;
revoke all on public.wallet_fund_hold_gate_v2 from public, anon, authenticated, service_role;

-- 2. Registry.
create table public.wallet_fund_holds_v2 (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  rail text not null check (rail in ('card', 'cop_transfer', 'mutuo')),
  request_key text not null check (request_key ~ '^[a-z0-9_.:-]{8,100}$'),
  amount_cents bigint not null check (amount_cents > 0),
  expires_at timestamptz not null,
  state text not null check (state in ('reserved', 'submitted', 'captured', 'cancelled', 'expired')),
  available_account_id uuid not null references public.wallet_accounts_v2(id) on delete restrict,
  pending_account_id uuid not null references public.wallet_accounts_v2(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, rail, request_key)
);
create index wallet_fund_holds_v2_owner_idx on public.wallet_fund_holds_v2(owner_id, created_at desc);
create index wallet_fund_holds_v2_open_expiry_idx on public.wallet_fund_holds_v2(expires_at)
  where state in ('reserved', 'submitted');
create index wallet_fund_holds_v2_available_account_idx on public.wallet_fund_holds_v2(available_account_id);
create index wallet_fund_holds_v2_pending_account_idx on public.wallet_fund_holds_v2(pending_account_id);

create table public.wallet_fund_hold_events_v2 (
  event_id uuid primary key default gen_random_uuid(),
  hold_id uuid not null references public.wallet_fund_holds_v2(id) on delete restrict,
  action text not null check (action in ('reserve', 'submit', 'capture', 'cancel', 'expire')),
  journal_entry_id uuid unique references public.wallet_journal_entries_v2(id) on delete restrict,
  provider text check (provider ~ '^[a-z0-9_-]{1,64}$'),
  program text check (program ~ '^[a-z0-9_-]{1,64}$'),
  evidence text check (evidence ~ '^[a-z0-9_.:-]{1,128}$'),
  created_at timestamptz not null default now(),
  unique (hold_id, action),
  -- A provider event identity can never be reused, even by another owner.
  unique (provider, program, evidence),
  check ((provider is null and program is null and evidence is null)
      or (provider is not null and program is not null and evidence is not null)),
  -- Only 'submit' moves no money; every other action must point at its balanced journal entry.
  check ((action = 'submit') = (journal_entry_id is null))
);

alter table public.wallet_fund_holds_v2 enable row level security;
alter table public.wallet_fund_hold_events_v2 enable row level security;
create policy wallet_fund_holds_v2_read_own on public.wallet_fund_holds_v2
  for select to authenticated using (owner_id = (select auth.uid()));
create policy wallet_fund_hold_events_v2_read_own on public.wallet_fund_hold_events_v2
  for select to authenticated using (exists (
    select 1 from public.wallet_fund_holds_v2 h
    where h.id = wallet_fund_hold_events_v2.hold_id and h.owner_id = (select auth.uid())));
revoke all on public.wallet_fund_holds_v2, public.wallet_fund_hold_events_v2 from public, anon, authenticated, service_role;
grant select on public.wallet_fund_holds_v2, public.wallet_fund_hold_events_v2 to authenticated, service_role;

-- Registry rows are facts: never updated except the state transition performed by the server functions, never deleted.
create function public._wallet_fund_hold_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'WALLET_FUND_HOLD_IMMUTABLE'; end if;
  if tg_table_name = 'wallet_fund_hold_events_v2' then raise exception 'WALLET_FUND_HOLD_IMMUTABLE'; end if;
  if new.id <> old.id or new.owner_id <> old.owner_id or new.rail <> old.rail or new.request_key <> old.request_key
     or new.amount_cents <> old.amount_cents or new.expires_at <> old.expires_at
     or new.available_account_id <> old.available_account_id or new.pending_account_id <> old.pending_account_id then
    raise exception 'WALLET_FUND_HOLD_IMMUTABLE';
  end if;
  return new;
end $$;
revoke all on function public._wallet_fund_hold_guard() from public, anon, authenticated, service_role;
create trigger wallet_fund_holds_v2_guard before update or delete on public.wallet_fund_holds_v2
  for each row execute function public._wallet_fund_hold_guard();
create trigger wallet_fund_hold_events_v2_guard before update or delete on public.wallet_fund_hold_events_v2
  for each row execute function public._wallet_fund_hold_guard();

-- 3. Clearing account that receives captured funds. A dedicated account: the shared external clearing account is never reused for unverified settlement.
insert into public.wallet_accounts_v2(user_id, account_code, account_kind, currency)
values (null, 'COP_FUND_HOLD_CLEARING', 'system_clearing', 'COP');

-- 4. Internal: post one balanced two-line entry for a hold action.
create function public._wallet_fund_hold_post(p_hold uuid, p_owner uuid, p_action text, p_from uuid, p_to uuid, p_amount bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into public.wallet_journal_entries_v2
    (id, subject_user_id, event_type, status, currency, idempotency_key, source_type, source_id, occurred_at, posted_at, metadata)
  values (v_id, p_owner, 'ledger.fund_hold_' || p_action, 'posted', 'COP',
    'fund.hold:' || p_hold::text || ':' || p_action, 'wallet_fund_hold', p_hold, clock_timestamp(), clock_timestamp(),
    jsonb_build_object('authoritative', true, 'amountCents', p_amount));
  insert into public.wallet_journal_postings_v2(entry_id, account_id, amount_cents, memo)
    values (v_id, p_from, -p_amount, 'Fund hold ' || p_action), (v_id, p_to, p_amount, 'Fund hold ' || p_action);
  perform public._wallet_ledger_assert_balanced(v_id);
  return v_id;
end $$;

create function public._wallet_fund_hold_pending_balance(p_account uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum(p.amount_cents), 0)::bigint
  from public.wallet_journal_postings_v2 p
  join public.wallet_journal_entries_v2 e on e.id = p.entry_id
  where p.account_id = p_account and e.status = 'posted' and e.metadata ->> 'authoritative' = 'true';
$$;

-- 5. Reserve (idempotent per owner/rail/key; replay is checked AFTER the wallet row lock).
create function public.reserve_wallet_funds_server(
  p_owner_id uuid, p_rail text, p_request_key text, p_amount_cents bigint, p_expires_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  w public.wallets%rowtype; h public.wallet_fund_holds_v2%rowtype;
  v_avail uuid; v_pend uuid; v_journal uuid; v_n bigint;
begin
  if p_owner_id is null or p_rail is null or p_rail not in ('card', 'cop_transfer', 'mutuo')
     or p_request_key is null or p_request_key !~ '^[a-z0-9_.:-]{8,100}$'
     or p_amount_cents is null or p_amount_cents <= 0
     or p_expires_at is null or not isfinite(p_expires_at) then
    raise exception 'HOLD_INVALID';
  end if;
  select * into w from public.wallets where user_id = p_owner_id and currency = 'COP' for update;
  if not found then raise exception 'HOLD_WALLET_MISSING'; end if;
  select * into h from public.wallet_fund_holds_v2 where owner_id = p_owner_id and rail = p_rail and request_key = p_request_key;
  if found then
    if h.amount_cents <> p_amount_cents or h.expires_at <> p_expires_at then raise exception 'HOLD_REPLAY_CONFLICT'; end if;
    return jsonb_build_object('holdId', h.id, 'state', h.state, 'idempotentReplay', true);
  end if;
  if not (select enabled from public.wallet_fund_hold_gate_v2) then raise exception 'HOLD_DISABLED'; end if;
  if p_expires_at <= clock_timestamp() then raise exception 'HOLD_EXPIRED'; end if;
  select id into v_avail from public.wallet_accounts_v2
    where user_id = p_owner_id and account_kind = 'user_available' and currency = 'COP' and status = 'active' for update;
  if v_avail is null then raise exception 'HOLD_ACCOUNT_INACTIVE'; end if;
  insert into public.wallet_accounts_v2(user_id, account_code, account_kind, currency)
    values (p_owner_id, 'COP_FUND_HOLD_PENDING', 'user_pending', 'COP') on conflict do nothing;
  select id into v_pend from public.wallet_accounts_v2
    where user_id = p_owner_id and account_code = 'COP_FUND_HOLD_PENDING' and account_kind = 'user_pending'
      and currency = 'COP' and status = 'active' for update;
  if v_pend is null then raise exception 'HOLD_ACCOUNT_INACTIVE'; end if;
  v_n := public._wallet_ledger_balance_cents(p_owner_id);
  if v_n <> w.balance_cents then raise exception 'HOLD_CACHE_DRIFT'; end if;
  if v_n < p_amount_cents then raise exception 'HOLD_INSUFFICIENT'; end if;
  insert into public.wallet_fund_holds_v2(owner_id, rail, request_key, amount_cents, expires_at, state, available_account_id, pending_account_id)
    values (p_owner_id, p_rail, p_request_key, p_amount_cents, p_expires_at, 'reserved', v_avail, v_pend) returning * into h;
  v_journal := public._wallet_fund_hold_post(h.id, p_owner_id, 'reserve', v_avail, v_pend, p_amount_cents);
  insert into public.wallet_fund_hold_events_v2(hold_id, action, journal_entry_id) values (h.id, 'reserve', v_journal);
  update public.wallets set balance_cents = v_n - p_amount_cents, updated_at = now() where id = w.id;
  if public._wallet_ledger_balance_cents(p_owner_id) <> v_n - p_amount_cents
     or public._wallet_fund_hold_pending_balance(v_pend) < 0 then
    raise exception 'HOLD_POSTING_MISMATCH';
  end if;
  return jsonb_build_object('holdId', h.id, 'state', h.state, 'idempotentReplay', false);
end $$;

-- 6. Transition: submit | capture | cancel | expire.
create function public.transition_wallet_fund_hold_server(
  p_owner_id uuid, p_hold_id uuid, p_action text,
  p_provider text default null, p_program text default null, p_evidence text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  w public.wallets%rowtype; h public.wallet_fund_holds_v2%rowtype; e public.wallet_fund_hold_events_v2%rowtype;
  v_journal uuid; v_dest uuid; v_n bigint; v_expected bigint; v_next text;
begin
  if p_action is null or p_action not in ('submit', 'capture', 'cancel', 'expire') then raise exception 'HOLD_ACTION_INVALID'; end if;
  if not ((p_provider is null and p_program is null and p_evidence is null)
      or (p_provider is not null and p_program is not null and p_evidence is not null
          and p_provider ~ '^[a-z0-9_-]{1,64}$' and p_program ~ '^[a-z0-9_-]{1,64}$' and p_evidence ~ '^[a-z0-9_.:-]{1,128}$')) then
    raise exception 'HOLD_EVIDENCE_INVALID';
  end if;
  select * into w from public.wallets where user_id = p_owner_id and currency = 'COP' for update;
  if not found then raise exception 'HOLD_WALLET_MISSING'; end if;
  select * into h from public.wallet_fund_holds_v2 where id = p_hold_id and owner_id = p_owner_id for update;
  if not found then raise exception 'HOLD_NOT_FOUND'; end if;
  select * into e from public.wallet_fund_hold_events_v2 where hold_id = h.id and action = p_action;
  if found then
    if (e.provider, e.program, e.evidence) is distinct from (p_provider, p_program, p_evidence) then raise exception 'HOLD_REPLAY_CONFLICT'; end if;
    return jsonb_build_object('holdId', h.id, 'state', h.state, 'idempotentReplay', true);
  end if;
  if h.state not in ('reserved', 'submitted') then raise exception 'HOLD_TERMINAL'; end if;
  if p_action = 'submit' then
    if h.state <> 'reserved' or h.expires_at <= clock_timestamp() or p_evidence is not null then raise exception 'HOLD_SUBMIT_INVALID'; end if;
    v_next := 'submitted';
  elsif p_action = 'capture' then
    if h.state <> 'submitted' or p_evidence is null then raise exception 'HOLD_CAPTURE_INVALID'; end if;
    v_next := 'captured';
  elsif p_action = 'expire' then
    if h.state <> 'reserved' or h.expires_at > clock_timestamp() or p_evidence is not null then raise exception 'HOLD_EXPIRY_INVALID'; end if;
    v_next := 'expired';
  else
    -- A submitted hold may only be cancelled with provider evidence; an unsubmitted one never with it.
    if (h.state = 'submitted') <> (p_evidence is not null) then raise exception 'HOLD_CANCEL_EVIDENCE_INVALID'; end if;
    v_next := 'cancelled';
  end if;
  perform 1 from public.wallet_accounts_v2 where id = h.available_account_id and user_id = p_owner_id
    and account_kind = 'user_available' and currency = 'COP' and status = 'active' for update;
  if not found then raise exception 'HOLD_ACCOUNT_INACTIVE'; end if;
  perform 1 from public.wallet_accounts_v2 where id = h.pending_account_id and user_id = p_owner_id
    and account_kind = 'user_pending' and currency = 'COP' and status = 'active' for update;
  if not found then raise exception 'HOLD_ACCOUNT_INACTIVE'; end if;
  v_n := public._wallet_ledger_balance_cents(p_owner_id); v_expected := v_n;
  if v_n <> w.balance_cents then raise exception 'HOLD_CACHE_DRIFT'; end if;
  if public._wallet_fund_hold_pending_balance(h.pending_account_id) < h.amount_cents then raise exception 'HOLD_PENDING_INSUFFICIENT'; end if;
  if p_action <> 'submit' then
    if p_action = 'capture' then
      select id into v_dest from public.wallet_accounts_v2
        where user_id is null and account_code = 'COP_FUND_HOLD_CLEARING' and currency = 'COP' and status = 'active';
    else
      v_dest := h.available_account_id; v_expected := v_n + h.amount_cents;
    end if;
    if v_dest is null then raise exception 'HOLD_CLEARING_MISSING'; end if;
    v_journal := public._wallet_fund_hold_post(h.id, p_owner_id, p_action, h.pending_account_id, v_dest, h.amount_cents);
    update public.wallets set balance_cents = v_expected, updated_at = now() where id = w.id;
  end if;
  insert into public.wallet_fund_hold_events_v2(hold_id, action, journal_entry_id, provider, program, evidence)
    values (h.id, p_action, v_journal, p_provider, p_program, p_evidence);
  update public.wallet_fund_holds_v2 set state = v_next, updated_at = now() where id = h.id;
  if public._wallet_ledger_balance_cents(p_owner_id) <> v_expected
     or public._wallet_fund_hold_pending_balance(h.pending_account_id) < 0 then
    raise exception 'HOLD_POSTING_MISMATCH';
  end if;
  return jsonb_build_object('holdId', h.id, 'state', v_next, 'idempotentReplay', false);
end $$;

-- 7. Privileges: server-only; helpers are not callable by any API role.
revoke all on function public._wallet_fund_hold_post(uuid, uuid, text, uuid, uuid, bigint) from public, anon, authenticated, service_role;
revoke all on function public._wallet_fund_hold_pending_balance(uuid) from public, anon, authenticated, service_role;
revoke all on function public.reserve_wallet_funds_server(uuid, text, text, bigint, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.transition_wallet_fund_hold_server(uuid, uuid, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.reserve_wallet_funds_server(uuid, text, text, bigint, timestamptz) to service_role;
grant execute on function public.transition_wallet_fund_hold_server(uuid, uuid, text, text, text, text) to service_role;

comment on table public.wallet_fund_holds_v2 is
  'Holds over Saldo CTG. Money moves only through the canonical ledger via server functions; creation is gated by wallet_fund_hold_gate_v2 (off).';
