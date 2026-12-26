-- 0202 withdrawal_policy_gate
-- Withdrawal policy controls for the investment withdrawal flow (docs/compliance/WITHDRAWAL_POLICY_DRAFT.md).
--
-- Everything here is OFF by default: while withdrawal_policy.enforced = false,
-- request_withdrawal() behaves exactly as in 0031. Business numbers (minimum,
-- caps, cooldown, expiry) are NOT invented here: the policy cannot be enforced
-- until every figure has been set by a SUPER_ADMIN (CHECK constraint).
--
-- Adds:
--   * investment_withdrawal_policy (singleton, server-only)
--   * payout destination change timestamp + admin verification fields
--   * request_withdrawal() with policy checks when enforced
--   * cancel_withdrawal() for the participant (REQUESTED only)
--   * expire_stale_withdrawals_server() (service_role)
--   * set_withdrawal_policy_server() (service_role)
--   * verify_payout_destination_server() (service_role)

-- ---------------------------------------------------------------------------
-- Policy singleton
-- ---------------------------------------------------------------------------
create table if not exists public.investment_withdrawal_policy (
  singleton boolean primary key default true check (singleton),
  enforced boolean not null default false,
  require_verified_kyc boolean not null default true,
  require_verified_destination boolean not null default true,
  min_amount_cents bigint check (min_amount_cents is null or min_amount_cents > 0),
  max_per_request_cents bigint check (max_per_request_cents is null or max_per_request_cents > 0),
  max_per_24h_cents bigint check (max_per_24h_cents is null or max_per_24h_cents > 0),
  max_per_30d_cents bigint check (max_per_30d_cents is null or max_per_30d_cents > 0),
  destination_cooldown_hours integer check (destination_cooldown_hours is null or destination_cooldown_hours >= 0),
  request_expiry_days integer check (request_expiry_days is null or request_expiry_days > 0),
  reason text,
  changed_by uuid references auth.users (id),
  changed_at timestamptz not null default now(),
  -- Fail closed: the policy cannot be switched on while any figure is undefined.
  constraint withdrawal_policy_figures_required check (
    not enforced or (
      min_amount_cents is not null
      and max_per_request_cents is not null
      and max_per_24h_cents is not null
      and max_per_30d_cents is not null
      and destination_cooldown_hours is not null
      and request_expiry_days is not null
    )
  ),
  constraint withdrawal_policy_caps_ordered check (
    (min_amount_cents is null or max_per_request_cents is null or min_amount_cents <= max_per_request_cents)
    and (max_per_request_cents is null or max_per_24h_cents is null or max_per_request_cents <= max_per_24h_cents)
    and (max_per_24h_cents is null or max_per_30d_cents is null or max_per_24h_cents <= max_per_30d_cents)
  )
);

insert into public.investment_withdrawal_policy (singleton) values (true) on conflict do nothing;

alter table public.investment_withdrawal_policy enable row level security;
revoke all on table public.investment_withdrawal_policy from public, anon, authenticated;
grant select, insert, update on table public.investment_withdrawal_policy to service_role;

comment on table public.investment_withdrawal_policy is
  'Server-only withdrawal policy singleton. enforced=false (default) keeps legacy behaviour. Figures are business decisions and stay NULL until set by a SUPER_ADMIN.';

-- ---------------------------------------------------------------------------
-- Destination change tracking and verification
-- ---------------------------------------------------------------------------
alter table public.investment_participant_profiles
  add column if not exists payout_destination_changed_at timestamptz,
  add column if not exists payout_destination_verified_at timestamptz,
  add column if not exists payout_destination_verified_by uuid references auth.users (id),
  add column if not exists payout_destination_verified_fingerprint text;

-- A changed destination is never verified until an admin verifies that exact fingerprint.
create or replace function public.set_investment_payout_destination(
  p_destination_masked text,
  p_destination_fingerprint text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_masked text;
  v_fingerprint text;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  v_masked := public._assert_masked_payout_destination(p_destination_masked);
  v_fingerprint := nullif(trim(p_destination_fingerprint),'');
  if v_fingerprint is null or length(v_fingerprint) < 8 then
    raise exception 'payout destination fingerprint is required';
  end if;

  if exists (
    select 1 from public.investment_withdrawal_requests
    where participant_user_id = auth.uid()
      and status in ('REQUESTED','UNDER_REVIEW','APPROVED','PAYMENT_PROCESSING')
  ) then
    raise exception 'payout destination cannot change while a withdrawal is active';
  end if;

  update public.investment_participant_profiles
  set bank_account_masked = v_masked,
      payout_destination_fingerprint = v_fingerprint,
      payout_destination_changed_at = case
        when payout_destination_fingerprint is distinct from v_fingerprint then now()
        else payout_destination_changed_at end
  where user_id = auth.uid();
  if not found then raise exception 'investment participant profile not found'; end if;

  insert into public.investment_audit_log(actor_id,action,entity,entity_id,new_value)
  select auth.uid(),'set_investment_payout_destination','investment_participant_profiles',id,
    jsonb_build_object('destination_masked',v_masked,'destination_fingerprint',v_fingerprint)
  from public.investment_participant_profiles where user_id=auth.uid();
end;
$$;
revoke all on function public.set_investment_payout_destination(text,text) from public,anon;
grant execute on function public.set_investment_payout_destination(text,text) to authenticated;

-- ---------------------------------------------------------------------------
-- request_withdrawal with policy checks (unchanged when enforced = false)
-- ---------------------------------------------------------------------------
create or replace function public.request_withdrawal(p_amount_cents bigint)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_spendable bigint;
  v_request_id uuid;
  v_masked text;
  v_fingerprint text;
  v_policy public.investment_withdrawal_policy;
  v_profile public.investment_participant_profiles;
  v_sum_24h bigint;
  v_sum_30d bigint;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_amount_cents is null or p_amount_cents<=0 then raise exception 'withdrawal amount must be positive'; end if;

  select * into v_profile from public.investment_participant_profiles where user_id=auth.uid();
  v_masked := v_profile.bank_account_masked;
  v_fingerprint := v_profile.payout_destination_fingerprint;
  if nullif(trim(v_masked),'') is null or nullif(trim(v_fingerprint),'') is null then
    raise exception 'register a payout destination before requesting withdrawal';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ctg-investment-spend:'||auth.uid()::text,0));

  select * into v_policy from public.investment_withdrawal_policy where singleton;
  if v_policy is null then raise exception 'withdrawal policy unavailable'; end if;

  if v_policy.enforced then
    if v_policy.require_verified_kyc and v_profile.kyc_status is distinct from 'VERIFIED' then
      raise exception 'identity verification required before withdrawing';
    end if;

    if v_policy.require_verified_destination and (
      v_profile.payout_destination_verified_at is null
      or v_profile.payout_destination_verified_fingerprint is distinct from v_fingerprint
    ) then
      raise exception 'payout destination not verified';
    end if;

    if v_profile.payout_destination_changed_at is not null
       and v_profile.payout_destination_changed_at + make_interval(hours => v_policy.destination_cooldown_hours) > now() then
      raise exception 'payout destination recently changed; waiting period in effect';
    end if;

    if p_amount_cents < v_policy.min_amount_cents then
      raise exception 'amount below the minimum withdrawal';
    end if;
    if p_amount_cents > v_policy.max_per_request_cents then
      raise exception 'amount exceeds the per-request withdrawal limit';
    end if;

    select
      coalesce(sum(amount_cents) filter (where created_at > now() - interval '24 hours'),0),
      coalesce(sum(amount_cents) filter (where created_at > now() - interval '30 days'),0)
    into v_sum_24h, v_sum_30d
    from public.investment_withdrawal_requests
    where participant_user_id = auth.uid()
      and status not in ('REJECTED','CANCELLED');

    if v_sum_24h + p_amount_cents > v_policy.max_per_24h_cents then
      raise exception 'amount exceeds the 24-hour withdrawal limit';
    end if;
    if v_sum_30d + p_amount_cents > v_policy.max_per_30d_cents then
      raise exception 'amount exceeds the 30-day withdrawal limit';
    end if;
  end if;

  v_spendable:=public.get_investment_spendable_balance(auth.uid());
  if p_amount_cents>v_spendable then
    raise exception 'amount exceeds spendable balance: % requested, % spendable',p_amount_cents,v_spendable;
  end if;

  insert into public.investment_withdrawal_requests(participant_user_id,amount_cents)
  values(auth.uid(),p_amount_cents) returning id into v_request_id;

  insert into public.investment_audit_log(actor_id,action,entity,entity_id,new_value)
  values(auth.uid(),'request_withdrawal','investment_withdrawal_requests',v_request_id,
    jsonb_build_object('amount_cents',p_amount_cents,'destination_masked',v_masked,
      'destination_fingerprint',v_fingerprint,'policy_enforced',v_policy.enforced));

  return v_request_id;
end;
$$;
revoke all on function public.request_withdrawal(bigint) from public,anon;
grant execute on function public.request_withdrawal(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- Participant cancellation (only while nobody has acted on the request)
-- ---------------------------------------------------------------------------
create or replace function public.cancel_withdrawal(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.investment_withdrawal_requests;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  select * into v_req from public.investment_withdrawal_requests
  where id = p_request_id for update;
  if v_req is null or v_req.participant_user_id <> auth.uid() then raise exception 'request not found'; end if;
  if v_req.status <> 'REQUESTED' then raise exception 'request already %', v_req.status; end if;

  update public.investment_withdrawal_requests
  set status = 'CANCELLED', admin_notes = coalesce(admin_notes,'') || 'Cancelled by participant'
  where id = p_request_id;

  insert into public.investment_audit_log(actor_id,action,entity,entity_id,new_value)
  values(auth.uid(),'cancel_withdrawal','investment_withdrawal_requests',p_request_id,
    jsonb_build_object('amount_cents',v_req.amount_cents));
end;
$$;
revoke all on function public.cancel_withdrawal(uuid) from public,anon;
grant execute on function public.cancel_withdrawal(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Server-only: expire stale REQUESTED withdrawals (releases the reservation)
-- ---------------------------------------------------------------------------
create or replace function public.expire_stale_withdrawals_server()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_policy public.investment_withdrawal_policy;
  v_count integer := 0;
  v_row record;
begin
  select * into v_policy from public.investment_withdrawal_policy where singleton;
  if v_policy is null or not v_policy.enforced or v_policy.request_expiry_days is null then
    return 0;
  end if;

  for v_row in
    select id, participant_user_id, amount_cents
    from public.investment_withdrawal_requests
    where status = 'REQUESTED'
      and created_at < now() - make_interval(days => v_policy.request_expiry_days)
    for update skip locked
  loop
    update public.investment_withdrawal_requests
    set status = 'CANCELLED', admin_notes = coalesce(admin_notes,'') || 'Expired by policy'
    where id = v_row.id;
    insert into public.investment_audit_log(actor_id,action,entity,entity_id,new_value)
    values(null,'expire_withdrawal','investment_withdrawal_requests',v_row.id,
      jsonb_build_object('amount_cents',v_row.amount_cents,'expiry_days',v_policy.request_expiry_days));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.expire_stale_withdrawals_server() from public, anon, authenticated;
grant execute on function public.expire_stale_withdrawals_server() to service_role;

-- ---------------------------------------------------------------------------
-- Server-only: set the policy (SUPER_ADMIN, reason required, audited)
-- ---------------------------------------------------------------------------
create or replace function public.set_withdrawal_policy_server(
  p_actor_user_id uuid,
  p_policy jsonb,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := nullif(trim(p_reason),'');
begin
  if v_reason is null or length(v_reason) < 10 then raise exception 'reason required (minimum 10 characters)'; end if;
  if not exists (
    select 1 from public.investment_participant_profiles
    where user_id = p_actor_user_id and investment_role = 'SUPER_ADMIN'
  ) then raise exception 'not authorized'; end if;

  update public.investment_withdrawal_policy set
    enforced = coalesce((p_policy->>'enforced')::boolean, enforced),
    require_verified_kyc = coalesce((p_policy->>'require_verified_kyc')::boolean, require_verified_kyc),
    require_verified_destination = coalesce((p_policy->>'require_verified_destination')::boolean, require_verified_destination),
    min_amount_cents = case when p_policy ? 'min_amount_cents' then (p_policy->>'min_amount_cents')::bigint else min_amount_cents end,
    max_per_request_cents = case when p_policy ? 'max_per_request_cents' then (p_policy->>'max_per_request_cents')::bigint else max_per_request_cents end,
    max_per_24h_cents = case when p_policy ? 'max_per_24h_cents' then (p_policy->>'max_per_24h_cents')::bigint else max_per_24h_cents end,
    max_per_30d_cents = case when p_policy ? 'max_per_30d_cents' then (p_policy->>'max_per_30d_cents')::bigint else max_per_30d_cents end,
    destination_cooldown_hours = case when p_policy ? 'destination_cooldown_hours' then (p_policy->>'destination_cooldown_hours')::integer else destination_cooldown_hours end,
    request_expiry_days = case when p_policy ? 'request_expiry_days' then (p_policy->>'request_expiry_days')::integer else request_expiry_days end,
    reason = v_reason,
    changed_by = p_actor_user_id,
    changed_at = now()
  where singleton;

  insert into public.investment_audit_log(actor_id,action,entity,entity_id,new_value)
  values(p_actor_user_id,'set_withdrawal_policy','investment_withdrawal_policy',null,
    jsonb_build_object('policy',p_policy,'reason',v_reason));
end;
$$;
revoke all on function public.set_withdrawal_policy_server(uuid,jsonb,text) from public, anon, authenticated;
grant execute on function public.set_withdrawal_policy_server(uuid,jsonb,text) to service_role;

-- ---------------------------------------------------------------------------
-- Server-only: an admin verifies that a participant's registered destination
-- belongs to the participant (after checking bank evidence off-platform).
-- ---------------------------------------------------------------------------
create or replace function public.verify_payout_destination_server(
  p_actor_user_id uuid,
  p_participant_user_id uuid,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fp text;
begin
  if not exists (
    select 1 from public.investment_participant_profiles
    where user_id = p_actor_user_id and investment_role in ('SUPER_ADMIN','FINANCE_ADMIN')
  ) then raise exception 'not authorized'; end if;
  if p_actor_user_id = p_participant_user_id then raise exception 'cannot verify own destination'; end if;
  if nullif(trim(p_note),'') is null or length(trim(p_note)) < 10 then raise exception 'verification note required'; end if;

  select payout_destination_fingerprint into v_fp
  from public.investment_participant_profiles where user_id = p_participant_user_id for update;
  if nullif(trim(v_fp),'') is null then raise exception 'no payout destination registered'; end if;

  update public.investment_participant_profiles
  set payout_destination_verified_at = now(),
      payout_destination_verified_by = p_actor_user_id,
      payout_destination_verified_fingerprint = v_fp
  where user_id = p_participant_user_id;

  insert into public.investment_audit_log(actor_id,action,entity,entity_id,new_value)
  select p_actor_user_id,'verify_payout_destination','investment_participant_profiles',id,
    jsonb_build_object('destination_fingerprint',v_fp,'note',trim(p_note))
  from public.investment_participant_profiles where user_id = p_participant_user_id;
end;
$$;
revoke all on function public.verify_payout_destination_server(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.verify_payout_destination_server(uuid,uuid,text) to service_role;
