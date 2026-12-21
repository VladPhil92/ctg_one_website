-- CTG Accelerate referral rewards (points, shadow-only, OFF by default).
-- Records that a referred person qualified and how many Rewards points the referrer
-- WOULD receive under the current policy. It does NOT credit reward_accounts or
-- reward_ledger_entries, wallets, investments or any money, and it never changes a
-- contract. Crediting the Rewards ledger requires a later migration after the
-- CTG Rewards promotion gates are met (docs/product/CTG_REWARDS_FOUNDATION_V1.md).
-- Reward amounts are configuration, not an approved commercial rate.

create table public.ctg_accelerate_reward_policy (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  points_per_referral integer not null default 0 check (points_per_referral between 0 and 100000),
  max_rewarded_referrals integer not null default 0 check (max_rewarded_referrals between 0 and 1000),
  version integer not null default 1 check (version >= 1),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  constraint ctg_accelerate_policy_enabled_needs_values
    check (not enabled or (points_per_referral > 0 and max_rewarded_referrals > 0))
);
insert into public.ctg_accelerate_reward_policy (id) values (true);

create table public.ctg_accelerate_reward_events (
  id uuid primary key default gen_random_uuid(),
  referrer_user_id uuid not null references auth.users(id) on delete cascade,
  referred_user_id uuid not null unique references auth.users(id) on delete cascade,
  points integer not null check (points > 0),
  policy_version integer not null,
  status text not null default 'ELIGIBLE' check (status in ('ELIGIBLE', 'REVERSED')),
  reversal_reason text check (reversal_reason is null or char_length(reversal_reason) <= 240),
  reversed_by uuid,
  created_at timestamptz not null default now(),
  reversed_at timestamptz,
  constraint ctg_accelerate_event_no_self check (referrer_user_id <> referred_user_id),
  constraint ctg_accelerate_event_reversal_fields check (
    (status = 'ELIGIBLE' and reversed_at is null)
    or (status = 'REVERSED' and reversed_at is not null and reversal_reason is not null)
  )
);
create index ctg_accelerate_reward_events_referrer_idx
  on public.ctg_accelerate_reward_events (referrer_user_id, created_at desc);

-- A reward fact is append-only: the only legal change is ELIGIBLE -> REVERSED.
create or replace function private.ctg_accelerate_reward_event_guard()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'referral reward events are append-only; reverse instead of deleting';
  end if;
  if new.referrer_user_id <> old.referrer_user_id or new.referred_user_id <> old.referred_user_id
     or new.points <> old.points or new.policy_version <> old.policy_version or new.created_at <> old.created_at then
    raise exception 'referral reward facts are immutable';
  end if;
  if old.status = 'REVERSED' and new.status <> 'REVERSED' then
    raise exception 'a reversed referral reward cannot be restored';
  end if;
  return new;
end;
$$;
revoke all on function private.ctg_accelerate_reward_event_guard() from public, anon, authenticated, service_role;
create trigger ctg_accelerate_reward_event_guard_trg
  before update or delete on public.ctg_accelerate_reward_events
  for each row execute function private.ctg_accelerate_reward_event_guard();

create or replace function private.ctg_accelerate_policy_touch()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.ctg_accelerate_policy_touch() from public, anon, authenticated, service_role;
create trigger ctg_accelerate_policy_touch_trg
  before update on public.ctg_accelerate_reward_policy
  for each row execute function private.ctg_accelerate_policy_touch();

-- Idempotent: one event per referred person, ever (a reversed one is never re-issued).
-- Qualification matches ctg_accelerate_referral_stats: verified investment KYC AND a
-- settled allocation. Returns how many events were created.
create or replace function public.ctg_accelerate_materialize_rewards_server(p_referrer uuid)
returns integer
language plpgsql security invoker
set search_path = pg_catalog, public
as $$
declare
  v_policy public.ctg_accelerate_reward_policy%rowtype;
  v_active integer;
  v_room integer;
  v_inserted integer := 0;
begin
  select * into v_policy from public.ctg_accelerate_reward_policy where id;
  if not found or not v_policy.enabled or v_policy.points_per_referral <= 0 then
    return 0;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ctg_accelerate_rewards:' || p_referrer::text, 0));
  select count(*) into v_active from public.ctg_accelerate_reward_events
   where referrer_user_id = p_referrer and status = 'ELIGIBLE';
  v_room := greatest(v_policy.max_rewarded_referrals - v_active, 0);
  if v_room = 0 then return 0; end if;

  with candidates as (
    select a.referred_user_id
      from public.ctg_accelerate_referral_attributions a
     where a.referrer_user_id = p_referrer
       and not exists (select 1 from public.ctg_accelerate_reward_events e where e.referred_user_id = a.referred_user_id)
       and exists (
         select 1
           from public.investment_participant_profiles ipp
           join public.investment_orders io on io.participant_user_id = ipp.user_id
          where ipp.user_id = a.referred_user_id
            and ipp.kyc_status = 'VERIFIED'
            and io.status = 'ALLOCATED'
            and io.allocation_id is not null)
     order by a.attributed_at, a.referred_user_id
     limit v_room
  ), ins as (
    insert into public.ctg_accelerate_reward_events (referrer_user_id, referred_user_id, points, policy_version)
    select p_referrer, c.referred_user_id, v_policy.points_per_referral, v_policy.version from candidates c
    on conflict (referred_user_id) do nothing
    returning 1
  )
  select count(*) into v_inserted from ins;
  return v_inserted;
end;
$$;

alter table public.ctg_accelerate_reward_policy enable row level security;
alter table public.ctg_accelerate_reward_events enable row level security;
revoke all on table public.ctg_accelerate_reward_policy, public.ctg_accelerate_reward_events
  from public, anon, authenticated, service_role;
-- No browser role touches these tables; authenticated server routes use service_role.
grant select, update on public.ctg_accelerate_reward_policy to service_role;
grant select, insert, update on public.ctg_accelerate_reward_events to service_role;
revoke all on function public.ctg_accelerate_materialize_rewards_server(uuid) from public, anon, authenticated, service_role;
grant execute on function public.ctg_accelerate_materialize_rewards_server(uuid) to service_role;

comment on table public.ctg_accelerate_reward_events is
  'Shadow referral reward facts (points the referrer would earn). Not a ledger credit; no balance, money or contract effect.';
