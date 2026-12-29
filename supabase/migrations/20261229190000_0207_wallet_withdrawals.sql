-- 0207 wallet_withdrawals
-- Withdrawals from Saldo CTG (wallet, COP) to a verified payout destination of the same holder.
--
-- Money never moves outside the canonical ledger (0086) and the fund-hold registry (0188):
--   request  -> reserve_wallet_funds_server (rail 'cop_transfer'): user_available -> user_pending
--   approve  -> hold 'submit' (no money movement)
--   paid     -> hold 'capture' with bank evidence: user_pending -> COP_FUND_HOLD_CLEARING (the debit)
--   reject / cancel / failed / expired -> hold cancel/expire: user_pending -> user_available (release)
--
-- Everything is server-only (service_role) and OFF by default:
--   * wallet_withdrawal_gate.enabled = false (this migration never turns it on);
--   * it additionally requires investment_withdrawal_policy.enforced = true (0202, which cannot be enforced
--     without every figure) and wallet_fund_hold_gate_v2.enabled = true (0188).
-- No existing data changes. No grant to anon/authenticated except read-own on the request and destination tables.

-- 1. Gate (single row, fail-closed).
create table public.wallet_withdrawal_gate (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  -- When true, the person who approved a withdrawal cannot also confirm its payment (two different operators).
  require_separate_payer boolean not null default false,
  reason text,
  changed_by uuid references auth.users (id),
  changed_at timestamptz not null default now()
);
insert into public.wallet_withdrawal_gate default values;
alter table public.wallet_withdrawal_gate enable row level security;
revoke all on public.wallet_withdrawal_gate from public, anon, authenticated, service_role;
grant select on public.wallet_withdrawal_gate to service_role;

-- 2. Payout destinations of wallet holders (masked reference only; the banking credential stays with the provider).
create table public.wallet_payout_destinations (
  user_id uuid primary key references public.profiles (id) on delete restrict,
  destination_masked text not null,
  destination_fingerprint text not null check (length(destination_fingerprint) >= 8),
  changed_at timestamptz not null default now(),
  verified_at timestamptz,
  verified_by uuid references auth.users (id),
  verified_fingerprint text,
  verification_note text
);
alter table public.wallet_payout_destinations enable row level security;
create policy wallet_payout_destinations_read_own on public.wallet_payout_destinations
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.wallet_payout_destinations from public, anon, authenticated, service_role;
grant select on public.wallet_payout_destinations to authenticated, service_role;

-- 3. Requests and append-only events.
create table public.wallet_withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete restrict,
  request_key text not null check (request_key ~ '^[a-z0-9_.:-]{8,100}$'),
  amount_cents bigint not null check (amount_cents > 0),
  status text not null default 'REQUESTED'
    check (status in ('REQUESTED', 'APPROVED', 'PAID', 'REJECTED', 'CANCELLED', 'EXPIRED', 'FAILED')),
  hold_id uuid not null unique references public.wallet_fund_holds_v2 (id) on delete restrict,
  destination_masked text not null,
  destination_fingerprint text not null,
  expires_at timestamptz not null,
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  review_reason text,
  confirmed_by uuid references auth.users (id),
  external_reference text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, request_key),
  check ((status = 'PAID') = (external_reference is not null and paid_at is not null and confirmed_by is not null))
);
create index wallet_withdrawal_requests_user_idx on public.wallet_withdrawal_requests (user_id, created_at desc);
create index wallet_withdrawal_requests_open_idx on public.wallet_withdrawal_requests (status, created_at)
  where status in ('REQUESTED', 'APPROVED');

create table public.wallet_withdrawal_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.wallet_withdrawal_requests (id) on delete restrict,
  action text not null check (action in ('request', 'approve', 'reject', 'cancel', 'expire', 'confirm', 'fail')),
  actor_id uuid references auth.users (id),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index wallet_withdrawal_events_request_idx on public.wallet_withdrawal_events (request_id, created_at);
create index wallet_withdrawal_events_actor_idx on public.wallet_withdrawal_events (actor_id);

alter table public.wallet_withdrawal_requests enable row level security;
alter table public.wallet_withdrawal_events enable row level security;
create policy wallet_withdrawal_requests_read_own on public.wallet_withdrawal_requests
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.wallet_withdrawal_requests, public.wallet_withdrawal_events from public, anon, authenticated, service_role;
grant select on public.wallet_withdrawal_requests to authenticated, service_role;
grant select on public.wallet_withdrawal_events to service_role;

-- Facts are never deleted; only the lifecycle columns may change.
create function public._wallet_withdrawal_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'WALLET_WITHDRAWAL_IMMUTABLE'; end if;
  if tg_table_name = 'wallet_withdrawal_events' then raise exception 'WALLET_WITHDRAWAL_IMMUTABLE'; end if;
  if new.id <> old.id or new.user_id <> old.user_id or new.request_key <> old.request_key
     or new.amount_cents <> old.amount_cents or new.hold_id <> old.hold_id
     or new.destination_masked <> old.destination_masked or new.destination_fingerprint <> old.destination_fingerprint
     or new.expires_at <> old.expires_at or new.created_at <> old.created_at then
    raise exception 'WALLET_WITHDRAWAL_IMMUTABLE';
  end if;
  if old.status in ('PAID', 'REJECTED', 'CANCELLED', 'EXPIRED', 'FAILED') and new.status <> old.status then
    raise exception 'WALLET_WITHDRAWAL_TERMINAL';
  end if;
  return new;
end $$;
revoke all on function public._wallet_withdrawal_guard() from public, anon, authenticated, service_role;
create trigger wallet_withdrawal_requests_guard before update or delete on public.wallet_withdrawal_requests
  for each row execute function public._wallet_withdrawal_guard();
create trigger wallet_withdrawal_events_guard before update or delete on public.wallet_withdrawal_events
  for each row execute function public._wallet_withdrawal_guard();

-- 4. Helpers (not callable by any API role).
create function public._wallet_withdrawal_assert_operator(p_actor uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_actor is null or not exists (
    select 1 from public.investment_participant_profiles
    where user_id = p_actor and investment_role in ('SUPER_ADMIN', 'FINANCE_ADMIN')
  ) then raise exception 'WITHDRAWAL_ACTOR_FORBIDDEN'; end if;
end $$;

-- Withdrawn or requested amount of one holder in a window, wallet and investment together, so limits are shared.
create function public._wallet_withdrawal_window_cents(p_user uuid, p_window interval)
returns bigint language sql stable security definer set search_path = '' as $$
  select (
    coalesce((select sum(amount_cents) from public.wallet_withdrawal_requests
      where user_id = p_user and created_at > clock_timestamp() - p_window
        and status in ('REQUESTED', 'APPROVED', 'PAID')), 0)
    +
    coalesce((select sum(amount_cents) from public.investment_withdrawal_requests
      where participant_user_id = p_user and created_at > clock_timestamp() - p_window
        and status not in ('REJECTED', 'CANCELLED')), 0)
  )::bigint;
$$;

create function public._wallet_withdrawal_event(p_request uuid, p_action text, p_actor uuid, p_details jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.wallet_withdrawal_events(request_id, action, actor_id, details) values (p_request, p_action, p_actor, p_details);
$$;

-- 5. Gate administration (SUPER_ADMIN, reason required, audited in the event-less admin audit table).
create function public.set_wallet_withdrawal_gate_server(
  p_actor_id uuid, p_enabled boolean, p_require_separate_payer boolean, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_reason text := nullif(trim(p_reason), '');
begin
  if v_reason is null or length(v_reason) < 10 then raise exception 'WITHDRAWAL_REASON_REQUIRED'; end if;
  if p_enabled is null or p_require_separate_payer is null then raise exception 'WITHDRAWAL_INVALID'; end if;
  if not exists (select 1 from public.investment_participant_profiles where user_id = p_actor_id and investment_role = 'SUPER_ADMIN') then
    raise exception 'WITHDRAWAL_ACTOR_FORBIDDEN';
  end if;
  update public.wallet_withdrawal_gate
    set enabled = p_enabled, require_separate_payer = p_require_separate_payer,
        reason = v_reason, changed_by = p_actor_id, changed_at = now()
    where singleton;
  insert into public.investment_audit_log(actor_id, action, entity, entity_id, new_value)
    values (p_actor_id, 'set_wallet_withdrawal_gate', 'wallet_withdrawal_gate', null,
      jsonb_build_object('enabled', p_enabled, 'require_separate_payer', p_require_separate_payer, 'reason', v_reason));
end $$;

-- 6. Destination: register (holder) and verify (operator, never one's own).
create function public.set_wallet_payout_destination_server(p_user_id uuid, p_masked text, p_fingerprint text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_masked text; v_fp text; v_old public.wallet_payout_destinations;
begin
  if p_user_id is null then raise exception 'WITHDRAWAL_INVALID'; end if;
  v_masked := public._assert_masked_payout_destination(p_masked);
  v_fp := nullif(trim(p_fingerprint), '');
  if v_fp is null or length(v_fp) < 8 then raise exception 'WITHDRAWAL_DESTINATION_INVALID'; end if;
  if exists (select 1 from public.wallet_withdrawal_requests where user_id = p_user_id and status in ('REQUESTED', 'APPROVED')) then
    raise exception 'WITHDRAWAL_DESTINATION_LOCKED';
  end if;
  select * into v_old from public.wallet_payout_destinations where user_id = p_user_id for update;
  if not found then
    insert into public.wallet_payout_destinations(user_id, destination_masked, destination_fingerprint) values (p_user_id, v_masked, v_fp);
  else
    update public.wallet_payout_destinations
      set destination_masked = v_masked, destination_fingerprint = v_fp,
          changed_at = case when v_old.destination_fingerprint is distinct from v_fp then now() else v_old.changed_at end
      where user_id = p_user_id;
  end if;
  insert into public.investment_audit_log(actor_id, action, entity, entity_id, new_value)
    values (p_user_id, 'set_wallet_payout_destination', 'wallet_payout_destinations', null,
      jsonb_build_object('destination_masked', v_masked, 'destination_fingerprint', v_fp));
end $$;

create function public.verify_wallet_payout_destination_server(p_actor_id uuid, p_user_id uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_fp text;
begin
  perform public._wallet_withdrawal_assert_operator(p_actor_id);
  if p_actor_id = p_user_id then raise exception 'WITHDRAWAL_SELF_REVIEW'; end if;
  if nullif(trim(p_note), '') is null or length(trim(p_note)) < 10 then raise exception 'WITHDRAWAL_REASON_REQUIRED'; end if;
  select destination_fingerprint into v_fp from public.wallet_payout_destinations where user_id = p_user_id for update;
  if v_fp is null then raise exception 'WITHDRAWAL_DESTINATION_REQUIRED'; end if;
  update public.wallet_payout_destinations
    set verified_at = now(), verified_by = p_actor_id, verified_fingerprint = v_fp, verification_note = trim(p_note)
    where user_id = p_user_id;
  insert into public.investment_audit_log(actor_id, action, entity, entity_id, new_value)
    values (p_actor_id, 'verify_wallet_payout_destination', 'wallet_payout_destinations', null,
      jsonb_build_object('user_id', p_user_id, 'destination_fingerprint', v_fp, 'note', trim(p_note)));
end $$;

-- 7. Request (idempotent per user/key). Rules and limits come from investment_withdrawal_policy (0202).
create function public.request_wallet_withdrawal_server(p_user_id uuid, p_amount_cents bigint, p_request_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_gate public.wallet_withdrawal_gate; v_policy public.investment_withdrawal_policy;
  v_dest public.wallet_payout_destinations; v_req public.wallet_withdrawal_requests;
  v_kyc text; v_hold jsonb; v_hold_id uuid; v_expires timestamptz;
begin
  if p_user_id is null or p_amount_cents is null or p_amount_cents <= 0
     or p_request_key is null or p_request_key !~ '^[a-z0-9_.:-]{8,100}$' then
    raise exception 'WITHDRAWAL_INVALID';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ctg-wallet-withdrawal:' || p_user_id::text, 0));

  select * into v_req from public.wallet_withdrawal_requests where user_id = p_user_id and request_key = p_request_key;
  if found then
    if v_req.amount_cents <> p_amount_cents then raise exception 'WITHDRAWAL_REPLAY_CONFLICT'; end if;
    return jsonb_build_object('requestId', v_req.id, 'status', v_req.status, 'idempotentReplay', true);
  end if;

  select * into v_gate from public.wallet_withdrawal_gate where singleton;
  if v_gate is null or not v_gate.enabled then raise exception 'WITHDRAWAL_DISABLED'; end if;
  select * into v_policy from public.investment_withdrawal_policy where singleton;
  if v_policy is null or not v_policy.enforced then raise exception 'WITHDRAWAL_POLICY_NOT_ENFORCED'; end if;

  if v_policy.require_verified_kyc then
    select kyc_status into v_kyc from public.profiles where id = p_user_id;
    if v_kyc is distinct from 'verified' then raise exception 'WITHDRAWAL_KYC_REQUIRED'; end if;
  end if;

  select * into v_dest from public.wallet_payout_destinations where user_id = p_user_id;
  if not found then raise exception 'WITHDRAWAL_DESTINATION_REQUIRED'; end if;
  if v_policy.require_verified_destination
     and (v_dest.verified_at is null or v_dest.verified_fingerprint is distinct from v_dest.destination_fingerprint) then
    raise exception 'WITHDRAWAL_DESTINATION_UNVERIFIED';
  end if;
  if v_dest.changed_at + make_interval(hours => v_policy.destination_cooldown_hours) > clock_timestamp() then
    raise exception 'WITHDRAWAL_DESTINATION_COOLDOWN';
  end if;

  if p_amount_cents < v_policy.min_amount_cents then raise exception 'WITHDRAWAL_BELOW_MINIMUM'; end if;
  if p_amount_cents > v_policy.max_per_request_cents then raise exception 'WITHDRAWAL_ABOVE_REQUEST_LIMIT'; end if;
  if public._wallet_withdrawal_window_cents(p_user_id, interval '24 hours') + p_amount_cents > v_policy.max_per_24h_cents then
    raise exception 'WITHDRAWAL_ABOVE_24H_LIMIT';
  end if;
  if public._wallet_withdrawal_window_cents(p_user_id, interval '30 days') + p_amount_cents > v_policy.max_per_30d_cents then
    raise exception 'WITHDRAWAL_ABOVE_30D_LIMIT';
  end if;

  v_expires := clock_timestamp() + make_interval(days => v_policy.request_expiry_days);
  -- Raises HOLD_DISABLED / HOLD_INSUFFICIENT / HOLD_WALLET_MISSING; nothing is written in that case.
  v_hold := public.reserve_wallet_funds_server(p_user_id, 'cop_transfer', p_request_key, p_amount_cents, v_expires);
  v_hold_id := (v_hold ->> 'holdId')::uuid;

  insert into public.wallet_withdrawal_requests(user_id, request_key, amount_cents, hold_id, destination_masked, destination_fingerprint, expires_at)
    values (p_user_id, p_request_key, p_amount_cents, v_hold_id, v_dest.destination_masked, v_dest.destination_fingerprint, v_expires)
    returning * into v_req;
  perform public._wallet_withdrawal_event(v_req.id, 'request', p_user_id,
    jsonb_build_object('amount_cents', p_amount_cents, 'destination_masked', v_dest.destination_masked));
  return jsonb_build_object('requestId', v_req.id, 'status', v_req.status, 'idempotentReplay', false);
end $$;

-- 8. Holder cancels while nobody has acted on the request.
create function public.cancel_wallet_withdrawal_server(p_user_id uuid, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_req public.wallet_withdrawal_requests;
begin
  select * into v_req from public.wallet_withdrawal_requests where id = p_request_id and user_id = p_user_id for update;
  if not found then raise exception 'WITHDRAWAL_NOT_FOUND'; end if;
  if v_req.status <> 'REQUESTED' then raise exception 'WITHDRAWAL_NOT_CANCELLABLE'; end if;
  perform public.transition_wallet_fund_hold_server(p_user_id, v_req.hold_id, 'cancel');
  update public.wallet_withdrawal_requests set status = 'CANCELLED', updated_at = now() where id = v_req.id;
  perform public._wallet_withdrawal_event(v_req.id, 'cancel', p_user_id, '{}'::jsonb);
  return jsonb_build_object('requestId', v_req.id, 'status', 'CANCELLED');
end $$;

-- 9. Operator review: approve (hold submit) or reject (hold released).
create function public.review_wallet_withdrawal_server(p_actor_id uuid, p_request_id uuid, p_approve boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_req public.wallet_withdrawal_requests; v_reason text := nullif(trim(p_reason), ''); v_kyc text; v_dest public.wallet_payout_destinations;
begin
  perform public._wallet_withdrawal_assert_operator(p_actor_id);
  if p_approve is null then raise exception 'WITHDRAWAL_INVALID'; end if;
  if not p_approve and (v_reason is null or length(v_reason) < 10) then raise exception 'WITHDRAWAL_REASON_REQUIRED'; end if;
  select * into v_req from public.wallet_withdrawal_requests where id = p_request_id for update;
  if not found then raise exception 'WITHDRAWAL_NOT_FOUND'; end if;
  if v_req.user_id = p_actor_id then raise exception 'WITHDRAWAL_SELF_REVIEW'; end if;
  if v_req.status <> 'REQUESTED' then raise exception 'WITHDRAWAL_NOT_REQUESTED'; end if;

  if p_approve then
    select kyc_status into v_kyc from public.profiles where id = v_req.user_id;
    if v_kyc is distinct from 'verified' then raise exception 'WITHDRAWAL_KYC_REQUIRED'; end if;
    select * into v_dest from public.wallet_payout_destinations where user_id = v_req.user_id;
    if not found or v_dest.destination_fingerprint is distinct from v_req.destination_fingerprint
       or v_dest.verified_fingerprint is distinct from v_req.destination_fingerprint then
      raise exception 'WITHDRAWAL_DESTINATION_UNVERIFIED';
    end if;
    perform public.transition_wallet_fund_hold_server(v_req.user_id, v_req.hold_id, 'submit');
    update public.wallet_withdrawal_requests
      set status = 'APPROVED', reviewed_by = p_actor_id, reviewed_at = now(), review_reason = v_reason, updated_at = now()
      where id = v_req.id;
    perform public._wallet_withdrawal_event(v_req.id, 'approve', p_actor_id, jsonb_build_object('reason', v_reason));
    return jsonb_build_object('requestId', v_req.id, 'status', 'APPROVED');
  end if;

  perform public.transition_wallet_fund_hold_server(v_req.user_id, v_req.hold_id, 'cancel');
  update public.wallet_withdrawal_requests
    set status = 'REJECTED', reviewed_by = p_actor_id, reviewed_at = now(), review_reason = v_reason, updated_at = now()
    where id = v_req.id;
  perform public._wallet_withdrawal_event(v_req.id, 'reject', p_actor_id, jsonb_build_object('reason', v_reason));
  return jsonb_build_object('requestId', v_req.id, 'status', 'REJECTED');
end $$;

-- 10. Payment confirmation: the debit exists only with a bank reference. A reference can never be reused.
create function public.confirm_wallet_withdrawal_server(
  p_actor_id uuid, p_request_id uuid, p_external_reference text, p_paid_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_req public.wallet_withdrawal_requests; v_gate public.wallet_withdrawal_gate; v_ref text := lower(nullif(trim(p_external_reference), ''));
begin
  perform public._wallet_withdrawal_assert_operator(p_actor_id);
  if v_ref is null or v_ref !~ '^[a-z0-9_.:-]{1,128}$' or p_paid_at is null or p_paid_at > clock_timestamp() + interval '5 minutes' then
    raise exception 'WITHDRAWAL_REFERENCE_INVALID';
  end if;
  select * into v_req from public.wallet_withdrawal_requests where id = p_request_id for update;
  if not found then raise exception 'WITHDRAWAL_NOT_FOUND'; end if;
  if v_req.status = 'PAID' then
    if v_req.external_reference is distinct from v_ref then raise exception 'WITHDRAWAL_REPLAY_CONFLICT'; end if;
    return jsonb_build_object('requestId', v_req.id, 'status', 'PAID', 'idempotentReplay', true);
  end if;
  if v_req.status <> 'APPROVED' then raise exception 'WITHDRAWAL_NOT_APPROVED'; end if;
  select * into v_gate from public.wallet_withdrawal_gate where singleton;
  if v_gate.require_separate_payer and v_req.reviewed_by = p_actor_id then raise exception 'WITHDRAWAL_SEPARATE_PAYER_REQUIRED'; end if;
  perform public.transition_wallet_fund_hold_server(v_req.user_id, v_req.hold_id, 'capture', 'bank', 'cop_withdrawal', v_ref);
  update public.wallet_withdrawal_requests
    set status = 'PAID', external_reference = v_ref, paid_at = p_paid_at, confirmed_by = p_actor_id, updated_at = now()
    where id = v_req.id;
  perform public._wallet_withdrawal_event(v_req.id, 'confirm', p_actor_id,
    jsonb_build_object('external_reference', v_ref, 'paid_at', p_paid_at, 'amount_cents', v_req.amount_cents));
  return jsonb_build_object('requestId', v_req.id, 'status', 'PAID', 'idempotentReplay', false);
end $$;

-- 11. Payment failed after approval: funds are released with evidence; the holder may request again.
create function public.fail_wallet_withdrawal_server(p_actor_id uuid, p_request_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_req public.wallet_withdrawal_requests; v_reason text := nullif(trim(p_reason), '');
begin
  perform public._wallet_withdrawal_assert_operator(p_actor_id);
  if v_reason is null or length(v_reason) < 10 then raise exception 'WITHDRAWAL_REASON_REQUIRED'; end if;
  select * into v_req from public.wallet_withdrawal_requests where id = p_request_id for update;
  if not found then raise exception 'WITHDRAWAL_NOT_FOUND'; end if;
  if v_req.status <> 'APPROVED' then raise exception 'WITHDRAWAL_NOT_APPROVED'; end if;
  perform public.transition_wallet_fund_hold_server(v_req.user_id, v_req.hold_id, 'cancel', 'bank', 'cop_withdrawal_failed',
    'failed.' || replace(v_req.id::text, '-', ''));
  update public.wallet_withdrawal_requests set status = 'FAILED', review_reason = v_reason, updated_at = now() where id = v_req.id;
  perform public._wallet_withdrawal_event(v_req.id, 'fail', p_actor_id, jsonb_build_object('reason', v_reason));
  return jsonb_build_object('requestId', v_req.id, 'status', 'FAILED');
end $$;

-- 12. Expiry sweep: unreviewed requests past their deadline release the reserved funds.
create function public.expire_wallet_withdrawals_server(p_limit integer default 100)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_row record; v_count integer := 0;
begin
  if p_limit is null or p_limit < 1 or p_limit > 1000 then raise exception 'WITHDRAWAL_INVALID'; end if;
  for v_row in
    select id, user_id, hold_id from public.wallet_withdrawal_requests
    where status = 'REQUESTED' and expires_at <= clock_timestamp()
    order by expires_at limit p_limit for update skip locked
  loop
    perform public.transition_wallet_fund_hold_server(v_row.user_id, v_row.hold_id, 'expire');
    update public.wallet_withdrawal_requests set status = 'EXPIRED', updated_at = now() where id = v_row.id;
    perform public._wallet_withdrawal_event(v_row.id, 'expire', null, '{}'::jsonb);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- 13. Reconciliation: every mismatch between a request and its hold, plus aging approvals.
create function public.get_wallet_withdrawal_reconciliation_server()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'paid_without_captured_hold', (select count(*) from public.wallet_withdrawal_requests r
      join public.wallet_fund_holds_v2 h on h.id = r.hold_id where r.status = 'PAID' and h.state <> 'captured'),
    'captured_hold_not_paid', (select count(*) from public.wallet_withdrawal_requests r
      join public.wallet_fund_holds_v2 h on h.id = r.hold_id where r.status <> 'PAID' and h.state = 'captured'),
    'released_hold_still_open', (select count(*) from public.wallet_withdrawal_requests r
      join public.wallet_fund_holds_v2 h on h.id = r.hold_id
      where r.status in ('REQUESTED', 'APPROVED') and h.state in ('cancelled', 'expired')),
    'requested_past_deadline', (select count(*) from public.wallet_withdrawal_requests
      where status = 'REQUESTED' and expires_at <= clock_timestamp()),
    'approved_older_than_3_days', (select count(*) from public.wallet_withdrawal_requests
      where status = 'APPROVED' and reviewed_at < clock_timestamp() - interval '3 days'));
$$;

-- 14. Privileges: server-only.
revoke all on function public._wallet_withdrawal_assert_operator(uuid) from public, anon, authenticated, service_role;
revoke all on function public._wallet_withdrawal_window_cents(uuid, interval) from public, anon, authenticated, service_role;
revoke all on function public._wallet_withdrawal_event(uuid, text, uuid, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.set_wallet_withdrawal_gate_server(uuid, boolean, boolean, text) from public, anon, authenticated, service_role;
revoke all on function public.set_wallet_payout_destination_server(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.verify_wallet_payout_destination_server(uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.request_wallet_withdrawal_server(uuid, bigint, text) from public, anon, authenticated, service_role;
revoke all on function public.cancel_wallet_withdrawal_server(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.review_wallet_withdrawal_server(uuid, uuid, boolean, text) from public, anon, authenticated, service_role;
revoke all on function public.confirm_wallet_withdrawal_server(uuid, uuid, text, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.fail_wallet_withdrawal_server(uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.expire_wallet_withdrawals_server(integer) from public, anon, authenticated, service_role;
revoke all on function public.get_wallet_withdrawal_reconciliation_server() from public, anon, authenticated, service_role;

grant execute on function public.set_wallet_withdrawal_gate_server(uuid, boolean, boolean, text) to service_role;
grant execute on function public.set_wallet_payout_destination_server(uuid, text, text) to service_role;
grant execute on function public.verify_wallet_payout_destination_server(uuid, uuid, text) to service_role;
grant execute on function public.request_wallet_withdrawal_server(uuid, bigint, text) to service_role;
grant execute on function public.cancel_wallet_withdrawal_server(uuid, uuid) to service_role;
grant execute on function public.review_wallet_withdrawal_server(uuid, uuid, boolean, text) to service_role;
grant execute on function public.confirm_wallet_withdrawal_server(uuid, uuid, text, timestamptz) to service_role;
grant execute on function public.fail_wallet_withdrawal_server(uuid, uuid, text) to service_role;
grant execute on function public.expire_wallet_withdrawals_server(integer) to service_role;
grant execute on function public.get_wallet_withdrawal_reconciliation_server() to service_role;

comment on table public.wallet_withdrawal_requests is
  'Saldo CTG withdrawals. Money moves only through the canonical ledger via fund holds (0188); gated by wallet_withdrawal_gate (off) and investment_withdrawal_policy.enforced.';
