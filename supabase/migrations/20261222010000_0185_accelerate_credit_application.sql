-- 0185: CTG Accelerate phase 3b - apply acceleration credit to an open PISAO mutuo that allows it.
--
-- Everything ships OFF: ctg_accelerate_application_settings.enabled = false, budget 0, and no loan
-- has acceleration_allowed. Nothing here moves cash, writes to the Saldo CTG ledger/wallet or to CTGO.
-- The only effect of an APPLIED credit is a reduction of the mutuo's outstanding principal inside
-- pisao_loan_installments (interest recomputed with the contract's own monthly formula). Maturity is never
-- changed: the number of installments and their due dates stay exactly as signed.
--
-- Rules (all enforced in SQL, fail closed):
--  * the user explicitly consents (hashed consent snapshot) to a stated amount for one loan;
--  * the loan must be ACTIVE and flagged acceleration_allowed by a SUPER_ADMIN, who records the written
--    agreement/addendum that permits the prepayment (the signed contract says prepayment needs one);
--  * the user needs enough ELIGIBLE (non-reversed) referral credit, net of requested/applied credit;
--  * a SUPER_ADMIN approves each request against a global budget (budget_cents) - REQUESTED holds
--    the user's credit, only APPLIED consumes budget;
--  * an applied credit can be reversed (exact restore of the stored schedule snapshot) while none of the
--    affected installments has been paid; a referral reward event cannot be reversed while its credit is committed.
-- Amounts: integer COP pesos for contracts, integer COP cents for credit. No floating point.

create table public.ctg_accelerate_application_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  budget_cents bigint not null default 0 check (budget_cents between 0 and 1000000000000),
  consent_version text not null default 'ACCEL-CONSENT-v1',
  reason text check (reason is null or char_length(reason) <= 500),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  constraint ctg_accelerate_application_enabled_needs_budget check (not enabled or (budget_cents > 0 and char_length(btrim(coalesce(reason, ''))) >= 10))
);
insert into public.ctg_accelerate_application_settings (id) values (true);

alter table public.pisao_loans
  add column acceleration_allowed boolean not null default false,
  add column acceleration_agreement_note text check (acceleration_agreement_note is null or char_length(acceleration_agreement_note) <= 500),
  add column acceleration_allowed_by uuid references auth.users(id),
  add column acceleration_allowed_at timestamptz,
  add constraint pisao_loans_acceleration_allowed_evidence check (
    not acceleration_allowed
    or (char_length(btrim(coalesce(acceleration_agreement_note, ''))) >= 10 and acceleration_allowed_by is not null and acceleration_allowed_at is not null));

create table public.ctg_accelerate_credit_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  loan_id uuid not null references public.pisao_loans(id) on delete restrict,
  amount_cop bigint not null check (amount_cop between 1 and 100000000),
  credit_cents bigint not null check (credit_cents = amount_cop * 100),
  status text not null default 'REQUESTED' check (status in ('REQUESTED', 'APPLIED', 'REJECTED', 'CANCELLED', 'REVERSED')),
  consent_version text not null,
  consent_sha256 text not null check (consent_sha256 ~ '^[0-9a-f]{64}$'),
  consent_snapshot text not null check (char_length(consent_snapshot) between 50 and 20000),
  accepted_at timestamptz not null default now(),
  accepted_ip text check (accepted_ip is null or char_length(accepted_ip) <= 64),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 100),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or char_length(decision_note) <= 500),
  schedule_before jsonb,
  reversed_by uuid references auth.users(id),
  reversed_at timestamptz,
  reversal_reason text check (reversal_reason is null or char_length(reversal_reason) <= 500),
  created_at timestamptz not null default now(),
  unique (user_id, idempotency_key),
  constraint ctg_accelerate_application_applied_fields check (
    status not in ('APPLIED', 'REVERSED') or (decided_by is not null and decided_at is not null and schedule_before is not null)),
  constraint ctg_accelerate_application_reversed_fields check (
    (status = 'REVERSED') = (reversed_at is not null and reversed_by is not null and reversal_reason is not null))
);
create index ctg_accelerate_applications_user_idx on public.ctg_accelerate_credit_applications (user_id, created_at desc);
create index ctg_accelerate_applications_queue_idx on public.ctg_accelerate_credit_applications (status, created_at desc);
create unique index ctg_accelerate_one_open_request_per_loan
  on public.ctg_accelerate_credit_applications (loan_id) where status = 'REQUESTED';

-- Facts are append-only: the consent, amount, loan and owner never change and rows are never deleted.
create or replace function private.ctg_accelerate_application_guard()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'credit applications are append-only; reverse instead of deleting';
  end if;
  if new.user_id <> old.user_id or new.loan_id <> old.loan_id or new.amount_cop <> old.amount_cop
     or new.credit_cents <> old.credit_cents or new.consent_sha256 <> old.consent_sha256
     or new.consent_snapshot <> old.consent_snapshot or new.consent_version <> old.consent_version
     or new.accepted_at <> old.accepted_at or new.created_at <> old.created_at then
    raise exception 'credit application facts are immutable';
  end if;
  if old.status in ('REJECTED', 'CANCELLED', 'REVERSED') and new.status <> old.status then
    raise exception 'credit application is in a terminal state';
  end if;
  if old.status = 'APPLIED' and new.status not in ('APPLIED', 'REVERSED') then
    raise exception 'an applied credit can only be reversed';
  end if;
  if old.status = 'REQUESTED' and new.status = 'REVERSED' then
    raise exception 'only an applied credit can be reversed';
  end if;
  return new;
end;
$$;
revoke all on function private.ctg_accelerate_application_guard() from public, anon, authenticated, service_role;
create trigger ctg_accelerate_application_guard_trg
  before update or delete on public.ctg_accelerate_credit_applications
  for each row execute function private.ctg_accelerate_application_guard();

-- Credit held by a referrer = ELIGIBLE reward events - applications that are REQUESTED or APPLIED.
create or replace function private.ctg_accelerate_available_credit_cents(p_user uuid, p_excluding_event uuid default null)
returns bigint language sql stable security definer set search_path = pg_catalog, public as $$
  select coalesce((select sum(e.credit_cents) from public.ctg_accelerate_reward_events e
                    where e.referrer_user_id = p_user and e.status = 'ELIGIBLE' and e.id is distinct from p_excluding_event), 0)
       - coalesce((select sum(a.credit_cents) from public.ctg_accelerate_credit_applications a
                    where a.user_id = p_user and a.status in ('REQUESTED', 'APPLIED')), 0);
$$;
revoke all on function private.ctg_accelerate_available_credit_cents(uuid, uuid) from public, anon, authenticated, service_role;

-- A referral reward cannot be reversed while its credit is already committed to a request or a contract.
create or replace function private.ctg_accelerate_reward_event_guard()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'referral reward events are append-only; reverse instead of deleting';
  end if;
  if (new.referrer_user_id is distinct from old.referrer_user_id and new.referrer_user_id is not null)
     or (new.referred_user_id is distinct from old.referred_user_id and new.referred_user_id is not null)
     or new.credit_cents <> old.credit_cents or new.policy_version <> old.policy_version or new.created_at <> old.created_at then
    raise exception 'referral reward facts are immutable';
  end if;
  if old.status = 'REVERSED' and new.status <> 'REVERSED' then
    raise exception 'a reversed referral reward cannot be restored';
  end if;
  if old.status = 'ELIGIBLE' and new.status = 'REVERSED' and old.referrer_user_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('ctg_accelerate_rewards:' || old.referrer_user_id::text, 0));
    if private.ctg_accelerate_available_credit_cents(old.referrer_user_id, old.id) < 0 then
      raise exception 'ACCELERATE_CREDIT_ALREADY_COMMITTED';
    end if;
  end if;
  return new;
end;
$$;

-- Principal reduction on the pending tail of a signed schedule. Returns the pre-change snapshot.
create or replace function private.ctg_accelerate_apply_to_schedule(p_loan_id uuid, p_amount_cop bigint)
returns jsonb language plpgsql set search_path = pg_catalog, public as $$
declare
  v_snapshot jsonb;
  v_outstanding bigint;
  v_first_opening bigint;
  v_remaining bigint := p_amount_cop;
  v_take bigint;
  v_balance bigint;
  r record;
begin
  select jsonb_agg(jsonb_build_object('month_no', month_no, 'opening', opening_balance_cop, 'interest', interest_cop, 'principal', principal_cop) order by month_no),
         coalesce(sum(principal_cop), 0)
    into v_snapshot, v_outstanding
    from public.pisao_loan_installments where loan_id = p_loan_id and status = 'PENDING';
  if v_snapshot is null then raise exception 'ACCELERATE_NO_PENDING_INSTALLMENTS'; end if;
  select opening_balance_cop into v_first_opening from public.pisao_loan_installments
   where loan_id = p_loan_id and status = 'PENDING' order by month_no limit 1;
  if v_first_opening <> v_outstanding then raise exception 'ACCELERATE_SCHEDULE_INVARIANT'; end if;
  -- Strictly less than the outstanding principal: settling a contract in full is a different contractual act.
  if p_amount_cop <= 0 or p_amount_cop >= v_outstanding then raise exception 'ACCELERATE_AMOUNT_OUT_OF_RANGE'; end if;

  for r in select month_no, principal_cop from public.pisao_loan_installments
            where loan_id = p_loan_id and status = 'PENDING' and principal_cop > 0 order by month_no desc for update loop
    exit when v_remaining = 0;
    v_take := least(r.principal_cop, v_remaining);
    update public.pisao_loan_installments set principal_cop = principal_cop - v_take
     where loan_id = p_loan_id and month_no = r.month_no;
    v_remaining := v_remaining - v_take;
  end loop;
  if v_remaining <> 0 then raise exception 'ACCELERATE_SCHEDULE_INVARIANT'; end if;

  v_balance := v_first_opening - p_amount_cop;
  for r in select month_no, principal_cop from public.pisao_loan_installments
            where loan_id = p_loan_id and status = 'PENDING' order by month_no loop
    update public.pisao_loan_installments
       set opening_balance_cop = v_balance, interest_cop = public._pisao_monthly_interest(v_balance)
     where loan_id = p_loan_id and month_no = r.month_no;
    v_balance := v_balance - r.principal_cop;
  end loop;
  if v_balance <> 0 then raise exception 'ACCELERATE_SCHEDULE_INVARIANT'; end if;
  return v_snapshot;
end;
$$;
revoke all on function private.ctg_accelerate_apply_to_schedule(uuid, bigint) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- server functions (service_role only)

create function public.ctg_accelerate_set_application_settings_server(
  p_actor_user_id uuid, p_enabled boolean, p_budget_cents bigint, p_reason text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_committed bigint;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_enabled is null or p_budget_cents is null or p_budget_cents < 0 or p_budget_cents > 1000000000000 then
    raise exception 'ACCELERATE_SETTINGS_INVALID';
  end if;
  if p_enabled and (p_budget_cents <= 0 or length(btrim(coalesce(p_reason, ''))) < 10) then
    raise exception 'ACCELERATE_SETTINGS_REASON_REQUIRED';
  end if;
  select coalesce(sum(credit_cents), 0) into v_committed from public.ctg_accelerate_credit_applications where status = 'APPLIED';
  if p_budget_cents < v_committed then raise exception 'ACCELERATE_BUDGET_BELOW_COMMITTED'; end if;
  update public.ctg_accelerate_application_settings
     set enabled = p_enabled, budget_cents = p_budget_cents, reason = nullif(left(btrim(coalesce(p_reason, '')), 500), ''),
         updated_by = p_actor_user_id, updated_at = now()
   where id;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'set_accelerate_application_settings', 'ctg_accelerate_application_settings',
          '00000000-0000-0000-0000-000000000185'::uuid,
          jsonb_build_object('enabled', p_enabled, 'budget_cents', p_budget_cents, 'reason', p_reason));
  return jsonb_build_object('enabled', p_enabled, 'budgetCents', p_budget_cents, 'committedCents', v_committed);
end $$;

create function public.ctg_accelerate_allow_loan_server(
  p_actor_user_id uuid, p_loan_id uuid, p_allowed boolean, p_agreement_note text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_loan public.pisao_loans;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_allowed is null then raise exception 'ACCELERATE_ALLOW_INVALID'; end if;
  if length(btrim(coalesce(p_agreement_note, ''))) < 10 then raise exception 'ACCELERATE_AGREEMENT_NOTE_REQUIRED'; end if;
  select * into v_loan from public.pisao_loans where id = p_loan_id for update;
  if not found then raise exception 'PISAO_NOT_FOUND'; end if;
  if v_loan.status <> 'ACTIVE' then raise exception 'PISAO_STATE_INVALID'; end if;
  if v_loan.acceleration_allowed = p_allowed then
    return jsonb_build_object('loanId', p_loan_id, 'accelerationAllowed', p_allowed, 'replayed', true);
  end if;
  if not p_allowed and exists (select 1 from public.ctg_accelerate_credit_applications a where a.loan_id = p_loan_id and a.status = 'REQUESTED') then
    raise exception 'ACCELERATE_OPEN_REQUEST';
  end if;
  update public.pisao_loans
     set acceleration_allowed = p_allowed,
         acceleration_agreement_note = left(btrim(p_agreement_note), 500),
         acceleration_allowed_by = p_actor_user_id,
         acceleration_allowed_at = now(),
         updated_at = now()
   where id = p_loan_id;
  insert into public.pisao_loan_events(loan_id, actor_user_id, actor_kind, event_type, detail)
  values (p_loan_id, p_actor_user_id, 'ADMIN', case when p_allowed then 'ACCELERATION_ALLOWED' else 'ACCELERATION_DISALLOWED' end,
          jsonb_build_object('agreement_note', btrim(p_agreement_note)));
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'ctg_accelerate_allow_loan', 'pisao_loans', p_loan_id,
          jsonb_build_object('allowed', p_allowed, 'agreement_note', btrim(p_agreement_note)));
  return jsonb_build_object('loanId', p_loan_id, 'accelerationAllowed', p_allowed, 'replayed', false);
end $$;

create function public.ctg_accelerate_request_application_server(
  p_user_id uuid, p_loan_id uuid, p_amount_cop bigint, p_consent_version text,
  p_consent_sha256 text, p_consent_snapshot text, p_accepted_ip text, p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_settings public.ctg_accelerate_application_settings;
  v_loan public.pisao_loans;
  v_existing public.ctg_accelerate_credit_applications;
  v_row public.ctg_accelerate_credit_applications;
  v_outstanding bigint;
begin
  if p_user_id is null or p_idempotency_key is null or char_length(p_idempotency_key) not between 8 and 100 then
    raise exception 'ACCELERATE_IDEMPOTENCY_REQUIRED';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ctg_accelerate_rewards:' || p_user_id::text, 0));
  select * into v_existing from public.ctg_accelerate_credit_applications where user_id = p_user_id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('id', v_existing.id, 'status', v_existing.status, 'replayed', true);
  end if;
  select * into v_settings from public.ctg_accelerate_application_settings where id;
  if not coalesce(v_settings.enabled, false) or v_settings.consent_version is distinct from p_consent_version then
    raise exception 'ACCELERATE_APPLICATION_DISABLED';
  end if;
  if p_amount_cop is null or p_amount_cop < 1 or p_amount_cop > 100000000
     or p_consent_sha256 !~ '^[0-9a-f]{64}$' or char_length(coalesce(p_consent_snapshot, '')) < 50 then
    raise exception 'ACCELERATE_REQUEST_INVALID';
  end if;
  select * into v_loan from public.pisao_loans where id = p_loan_id and user_id = p_user_id for update;
  if not found then raise exception 'PISAO_NOT_FOUND'; end if;
  if v_loan.status <> 'ACTIVE' or not v_loan.acceleration_allowed then raise exception 'ACCELERATE_LOAN_NOT_ELIGIBLE'; end if;
  select coalesce(sum(principal_cop), 0) into v_outstanding from public.pisao_loan_installments
   where loan_id = p_loan_id and status = 'PENDING';
  if p_amount_cop >= v_outstanding then raise exception 'ACCELERATE_AMOUNT_OUT_OF_RANGE'; end if;
  if private.ctg_accelerate_available_credit_cents(p_user_id) < p_amount_cop * 100 then
    raise exception 'ACCELERATE_INSUFFICIENT_CREDIT';
  end if;
  if exists (select 1 from public.ctg_accelerate_credit_applications where loan_id = p_loan_id and status = 'REQUESTED') then
    raise exception 'ACCELERATE_OPEN_REQUEST';
  end if;
  insert into public.ctg_accelerate_credit_applications(
    user_id, loan_id, amount_cop, credit_cents, consent_version, consent_sha256, consent_snapshot, accepted_ip, idempotency_key)
  values (p_user_id, p_loan_id, p_amount_cop, p_amount_cop * 100, p_consent_version, p_consent_sha256,
          p_consent_snapshot, left(p_accepted_ip, 64), p_idempotency_key)
  returning * into v_row;
  insert into public.pisao_loan_events(loan_id, actor_user_id, actor_kind, event_type, detail)
  values (p_loan_id, p_user_id, 'USER', 'ACCELERATION_REQUESTED',
          jsonb_build_object('application_id', v_row.id, 'amount_cop', p_amount_cop, 'consent_sha256', p_consent_sha256));
  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'replayed', false);
end $$;

create function public.ctg_accelerate_cancel_application_server(p_user_id uuid, p_application_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.ctg_accelerate_credit_applications;
begin
  perform pg_advisory_xact_lock(hashtextextended('ctg_accelerate_rewards:' || p_user_id::text, 0));
  select * into v_row from public.ctg_accelerate_credit_applications where id = p_application_id and user_id = p_user_id for update;
  if not found then raise exception 'ACCELERATE_NOT_FOUND'; end if;
  if v_row.status = 'CANCELLED' then return jsonb_build_object('id', v_row.id, 'status', 'CANCELLED', 'replayed', true); end if;
  if v_row.status <> 'REQUESTED' then raise exception 'ACCELERATE_STATE_INVALID'; end if;
  update public.ctg_accelerate_credit_applications set status = 'CANCELLED', decided_at = now() where id = v_row.id;
  insert into public.pisao_loan_events(loan_id, actor_user_id, actor_kind, event_type, detail)
  values (v_row.loan_id, p_user_id, 'USER', 'ACCELERATION_CANCELLED', jsonb_build_object('application_id', v_row.id));
  return jsonb_build_object('id', v_row.id, 'status', 'CANCELLED', 'replayed', false);
end $$;

create function public.ctg_accelerate_decide_application_server(
  p_actor_user_id uuid, p_application_id uuid, p_approve boolean, p_note text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_app public.ctg_accelerate_credit_applications;
  v_loan public.pisao_loans;
  v_settings public.ctg_accelerate_application_settings;
  v_committed bigint;
  v_snapshot jsonb;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_approve is null or length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'ACCELERATE_NOTE_REQUIRED'; end if;
  select * into v_app from public.ctg_accelerate_credit_applications where id = p_application_id for update;
  if not found then raise exception 'ACCELERATE_NOT_FOUND'; end if;
  if (p_approve and v_app.status = 'APPLIED') or (not p_approve and v_app.status = 'REJECTED') then
    return jsonb_build_object('id', v_app.id, 'status', v_app.status, 'replayed', true);
  end if;
  if v_app.status <> 'REQUESTED' then raise exception 'ACCELERATE_STATE_INVALID'; end if;

  if not p_approve then
    update public.ctg_accelerate_credit_applications
       set status = 'REJECTED', decided_by = p_actor_user_id, decided_at = now(), decision_note = left(btrim(p_note), 500)
     where id = v_app.id;
    insert into public.pisao_loan_events(loan_id, actor_user_id, actor_kind, event_type, detail)
    values (v_app.loan_id, p_actor_user_id, 'ADMIN', 'ACCELERATION_REJECTED', jsonb_build_object('application_id', v_app.id));
    insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
    values (p_actor_user_id, 'ctg_accelerate_reject_application', 'ctg_accelerate_credit_applications', v_app.id,
            jsonb_build_object('note', btrim(p_note)));
    return jsonb_build_object('id', v_app.id, 'status', 'REJECTED', 'replayed', false);
  end if;

  select * into v_settings from public.ctg_accelerate_application_settings where id;
  if not v_settings.enabled then raise exception 'ACCELERATE_APPLICATION_DISABLED'; end if;
  select * into v_loan from public.pisao_loans where id = v_app.loan_id for update;
  if v_loan.status <> 'ACTIVE' or not v_loan.acceleration_allowed then raise exception 'ACCELERATE_LOAN_NOT_ELIGIBLE'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ctg_accelerate_budget', 0));
  select coalesce(sum(credit_cents), 0) into v_committed from public.ctg_accelerate_credit_applications where status = 'APPLIED';
  if v_committed + v_app.credit_cents > v_settings.budget_cents then raise exception 'ACCELERATE_BUDGET_EXCEEDED'; end if;

  v_snapshot := private.ctg_accelerate_apply_to_schedule(v_app.loan_id, v_app.amount_cop);
  update public.ctg_accelerate_credit_applications
     set status = 'APPLIED', decided_by = p_actor_user_id, decided_at = now(),
         decision_note = left(btrim(p_note), 500), schedule_before = v_snapshot
   where id = v_app.id;
  insert into public.pisao_loan_events(loan_id, actor_user_id, actor_kind, event_type, detail)
  values (v_app.loan_id, p_actor_user_id, 'ADMIN', 'ACCELERATION_APPLIED',
          jsonb_build_object('application_id', v_app.id, 'amount_cop', v_app.amount_cop));
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'ctg_accelerate_apply_application', 'ctg_accelerate_credit_applications', v_app.id,
          jsonb_build_object('loan_id', v_app.loan_id, 'amount_cop', v_app.amount_cop, 'credit_cents', v_app.credit_cents, 'note', btrim(p_note)));
  return jsonb_build_object('id', v_app.id, 'status', 'APPLIED', 'replayed', false);
end $$;

create function public.ctg_accelerate_reverse_application_server(
  p_actor_user_id uuid, p_application_id uuid, p_reason text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_app public.ctg_accelerate_credit_applications;
  v_loan public.pisao_loans;
  s jsonb;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'ACCELERATE_NOTE_REQUIRED'; end if;
  select * into v_app from public.ctg_accelerate_credit_applications where id = p_application_id for update;
  if not found then raise exception 'ACCELERATE_NOT_FOUND'; end if;
  if v_app.status = 'REVERSED' then return jsonb_build_object('id', v_app.id, 'status', 'REVERSED', 'replayed', true); end if;
  if v_app.status <> 'APPLIED' then raise exception 'ACCELERATE_STATE_INVALID'; end if;
  select * into v_loan from public.pisao_loans where id = v_app.loan_id for update;
  -- Last in, first out: a later applied credit on the same loan must be reversed first.
  if exists (select 1 from public.ctg_accelerate_credit_applications a
              where a.loan_id = v_app.loan_id and a.status = 'APPLIED' and a.decided_at > v_app.decided_at and a.id <> v_app.id) then
    raise exception 'ACCELERATE_REVERSE_LATER_FIRST';
  end if;
  -- Fail closed once any affected installment has been settled since.
  for s in select value from jsonb_array_elements(v_app.schedule_before) loop
    if not exists (select 1 from public.pisao_loan_installments i
                    where i.loan_id = v_app.loan_id and i.month_no = (s->>'month_no')::integer and i.status = 'PENDING') then
      raise exception 'ACCELERATE_REVERSE_INSTALLMENT_SETTLED';
    end if;
  end loop;
  for s in select value from jsonb_array_elements(v_app.schedule_before) loop
    update public.pisao_loan_installments
       set opening_balance_cop = (s->>'opening')::bigint, interest_cop = (s->>'interest')::bigint, principal_cop = (s->>'principal')::bigint
     where loan_id = v_app.loan_id and month_no = (s->>'month_no')::integer;
  end loop;
  update public.ctg_accelerate_credit_applications
     set status = 'REVERSED', reversed_by = p_actor_user_id, reversed_at = now(), reversal_reason = left(btrim(p_reason), 500)
   where id = v_app.id;
  insert into public.pisao_loan_events(loan_id, actor_user_id, actor_kind, event_type, detail)
  values (v_app.loan_id, p_actor_user_id, 'ADMIN', 'ACCELERATION_REVERSED',
          jsonb_build_object('application_id', v_app.id, 'amount_cop', v_app.amount_cop));
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'ctg_accelerate_reverse_application', 'ctg_accelerate_credit_applications', v_app.id,
          jsonb_build_object('loan_id', v_app.loan_id, 'amount_cop', v_app.amount_cop, 'reason', btrim(p_reason)));
  return jsonb_build_object('id', v_app.id, 'status', 'REVERSED', 'replayed', false);
end $$;

-- ---------------------------------------------------------------- privileges
alter table public.ctg_accelerate_application_settings enable row level security;
alter table public.ctg_accelerate_credit_applications enable row level security;
revoke all on table public.ctg_accelerate_application_settings, public.ctg_accelerate_credit_applications
  from public, anon, authenticated, service_role;
grant select on public.ctg_accelerate_application_settings to service_role;
grant select on public.ctg_accelerate_credit_applications to service_role;

revoke all on function public.ctg_accelerate_set_application_settings_server(uuid, boolean, bigint, text) from public, anon, authenticated, service_role;
revoke all on function public.ctg_accelerate_allow_loan_server(uuid, uuid, boolean, text) from public, anon, authenticated, service_role;
revoke all on function public.ctg_accelerate_request_application_server(uuid, uuid, bigint, text, text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.ctg_accelerate_cancel_application_server(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.ctg_accelerate_decide_application_server(uuid, uuid, boolean, text) from public, anon, authenticated, service_role;
revoke all on function public.ctg_accelerate_reverse_application_server(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.ctg_accelerate_set_application_settings_server(uuid, boolean, bigint, text) to service_role;
grant execute on function public.ctg_accelerate_allow_loan_server(uuid, uuid, boolean, text) to service_role;
grant execute on function public.ctg_accelerate_request_application_server(uuid, uuid, bigint, text, text, text, text, text) to service_role;
grant execute on function public.ctg_accelerate_cancel_application_server(uuid, uuid) to service_role;
grant execute on function public.ctg_accelerate_decide_application_server(uuid, uuid, boolean, text) to service_role;
grant execute on function public.ctg_accelerate_reverse_application_server(uuid, uuid, text) to service_role;

comment on table public.ctg_accelerate_credit_applications is
  'User-consented requests to apply referral acceleration credit as principal reduction on an open PISAO mutuo that allows it. OFF by default; never touches wallet, CTGO or maturity.';
