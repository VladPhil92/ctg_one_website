-- Investor missions rewarded in CTGO: catalogue + idempotent completions, shadow-only, OFF by default.
-- A mission is a NON-FINANCIAL action whose completion is verified from server-side facts
-- (identity verified, an approved transparency comment). Missions NEVER depend on the amount invested,
-- on buying/holding CTGO, or on referrals (CTG Accelerate is the separate referral system).
-- This migration only RECORDS that a person completed a mission and how many whole CTGO the program
-- WOULD owe under the current policy. It does NOT transfer tokens, credit a wallet, Rewards ledger,
-- investment or contract, and it moves no money. Delivering CTGO on-chain needs its own migration,
-- custody/payout design and legal approval. Reward amounts are configuration, not an approved rate.
-- Whole CTGO only (bigint), never floating point.

create table public.ctgo_mission_program (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  budget_ctgo bigint not null default 0 check (budget_ctgo between 0 and 1000000000),
  version integer not null default 1 check (version >= 1),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  constraint ctgo_mission_program_enabled_needs_budget check (not enabled or budget_ctgo > 0)
);
insert into public.ctgo_mission_program (id) values (true);

create table public.ctgo_missions (
  code text primary key check (code ~ '^[a-z][a-z0-9_]{2,40}$'),
  title text not null check (char_length(title) between 3 and 80),
  description text not null check (char_length(description) between 3 and 300),
  -- Server-verifiable fact; closed list, extended only by a new migration.
  verification text not null check (verification in ('KYC_VERIFIED', 'TRANSPARENCY_COMMENT_APPROVED')),
  reward_ctgo bigint not null default 0 check (reward_ctgo between 0 and 1000000),
  active boolean not null default false,
  sort_order integer not null default 100,
  updated_at timestamptz not null default now(),
  constraint ctgo_missions_active_needs_reward check (not active or reward_ctgo > 0)
);
insert into public.ctgo_missions (code, title, description, verification, sort_order) values
  ('verify_identity', 'Verifica tu identidad', 'Completa y obtén la aprobación de tu verificación de identidad.', 'KYC_VERIFIED', 10),
  ('first_approved_comment', 'Aporta a la transparencia', 'Publica un comentario sobre una actualización de proyecto y que sea aprobado por moderación.', 'TRANSPARENCY_COMMENT_APPROVED', 20);

create table public.ctgo_mission_completions (
  id uuid primary key default gen_random_uuid(),
  mission_code text not null references public.ctgo_missions(code),
  -- Retained facts: closing an account anonymises (SET NULL) instead of deleting history.
  user_id uuid references auth.users(id) on delete set null,
  reward_ctgo bigint not null check (reward_ctgo > 0),
  program_version integer not null,
  status text not null default 'ACCRUED' check (status in ('ACCRUED', 'REVERSED')),
  reversal_reason text check (reversal_reason is null or char_length(reversal_reason) <= 240),
  reversed_by uuid,
  created_at timestamptz not null default now(),
  reversed_at timestamptz,
  constraint ctgo_completion_reversal_fields check (
    (status = 'ACCRUED' and reversed_at is null)
    or (status = 'REVERSED' and reversed_at is not null and reversal_reason is not null)
  )
);
-- One completion per person per mission, ever (idempotent; a reversed one is never re-issued).
create unique index ctgo_mission_completions_once_idx
  on public.ctgo_mission_completions (mission_code, user_id) where user_id is not null;
create index ctgo_mission_completions_user_idx on public.ctgo_mission_completions (user_id, created_at desc);

create or replace function private.ctgo_mission_completion_guard()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'mission completions are append-only; reverse instead of deleting';
  end if;
  if (new.user_id is distinct from old.user_id and new.user_id is not null)
     or new.mission_code <> old.mission_code or new.reward_ctgo <> old.reward_ctgo
     or new.program_version <> old.program_version or new.created_at <> old.created_at then
    raise exception 'mission completion facts are immutable';
  end if;
  if old.status = 'REVERSED' and new.status <> 'REVERSED' then
    raise exception 'a reversed mission completion cannot be restored';
  end if;
  return new;
end;
$$;
revoke all on function private.ctgo_mission_completion_guard() from public, anon, authenticated, service_role;
create trigger ctgo_mission_completion_guard_trg
  before update or delete on public.ctgo_mission_completions
  for each row execute function private.ctgo_mission_completion_guard();

create or replace function private.ctgo_mission_touch()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  new.updated_at := now();
  if tg_table_name = 'ctgo_mission_program' then new.version := old.version + 1; end if;
  return new;
end;
$$;
revoke all on function private.ctgo_mission_touch() from public, anon, authenticated, service_role;
create trigger ctgo_mission_program_touch_trg before update on public.ctgo_mission_program
  for each row execute function private.ctgo_mission_touch();
create trigger ctgo_missions_touch_trg before update on public.ctgo_missions
  for each row execute function private.ctgo_mission_touch();

-- Idempotent and serialised program-wide so the budget can never be exceeded.
-- Returns how many completions were created for this person.
create or replace function public.ctgo_missions_materialize_server(p_user uuid)
returns integer
language plpgsql security invoker
set search_path = pg_catalog, public
as $$
declare
  v_program public.ctgo_mission_program%rowtype;
  v_spent bigint;
  v_inserted integer := 0;
  m record;
  v_done boolean;
begin
  select * into v_program from public.ctgo_mission_program where id;
  if not found or not v_program.enabled or v_program.budget_ctgo <= 0 then return 0; end if;
  perform pg_advisory_xact_lock(hashtextextended('ctgo_missions_budget', 0));
  select coalesce(sum(reward_ctgo), 0) into v_spent from public.ctgo_mission_completions where status = 'ACCRUED';

  for m in select * from public.ctgo_missions where active and reward_ctgo > 0 order by sort_order, code loop
    if exists (select 1 from public.ctgo_mission_completions c where c.mission_code = m.code and c.user_id = p_user) then
      continue;
    end if;
    v_done := case m.verification
      when 'KYC_VERIFIED' then exists (
        select 1 from public.investment_participant_profiles ipp
         where ipp.user_id = p_user and ipp.kyc_status = 'VERIFIED')
      when 'TRANSPARENCY_COMMENT_APPROVED' then exists (
        select 1 from public.project_update_comments pc
         where pc.user_id = p_user and pc.status = 'APPROVED')
      else false end;
    if v_done and v_spent + m.reward_ctgo <= v_program.budget_ctgo then
      insert into public.ctgo_mission_completions (mission_code, user_id, reward_ctgo, program_version)
      values (m.code, p_user, m.reward_ctgo, v_program.version)
      on conflict do nothing;
      if found then v_spent := v_spent + m.reward_ctgo; v_inserted := v_inserted + 1; end if;
    end if;
  end loop;
  return v_inserted;
end;
$$;

alter table public.ctgo_mission_program enable row level security;
alter table public.ctgo_missions enable row level security;
alter table public.ctgo_mission_completions enable row level security;
revoke all on table public.ctgo_mission_program, public.ctgo_missions, public.ctgo_mission_completions
  from public, anon, authenticated, service_role;
-- No browser role touches these tables; authenticated server routes use service_role.
grant select, update on public.ctgo_mission_program to service_role;
grant select, update on public.ctgo_missions to service_role;
grant select, insert, update on public.ctgo_mission_completions to service_role;
revoke all on function public.ctgo_missions_materialize_server(uuid) from public, anon, authenticated, service_role;
grant execute on function public.ctgo_missions_materialize_server(uuid) to service_role;

comment on table public.ctgo_mission_completions is
  'Shadow CTGO mission facts (whole CTGO the program would owe). No token transfer, wallet, Rewards ledger or money effect.';
