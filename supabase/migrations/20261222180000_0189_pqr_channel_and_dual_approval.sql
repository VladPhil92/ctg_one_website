-- 0189: PQR channel (peticiones, quejas, reclamos y sugerencias) + optional dual approval for sensitive admin actions.
--
-- Part A, PQR: a public intake with a radicado (case number), an access code only the requester receives, a status
-- history that is append-only, and a SUPER_ADMIN handling function. The channel is always available; it is a
-- compliance surface, not a feature flag. Only a SHA-256 of the access code and of the requester network address is
-- stored. No existing data changes.
--
-- Part B, dual approval: a request/approve/consume workflow so that a sensitive admin action can require a second,
-- different person (SUPER_ADMIN or FINANCE_ADMIN). It is OFF by default (admin_dual_approval_gate.enabled = false) and
-- this migration never turns it on. While it is off, every existing admin path behaves exactly as before.
--
-- Neither part moves money, touches the ledger, or grants anything to anon/authenticated. Every function below is
-- server-only (service_role). Legal terms (response deadlines, retention) are NOT decided here: the 15-day response
-- target is an internal operating target pending lawyer confirmation.

-- ============================== Part A: PQR ==============================
create sequence public.pqr_radicado_seq as bigint start 1;

create table public.pqr_cases (
  id uuid primary key default gen_random_uuid(),
  radicado text not null unique check (radicado ~ '^PQR-[0-9]{4}-[0-9]{6,}$'),
  kind text not null check (kind in ('PETICION', 'QUEJA', 'RECLAMO', 'SUGERENCIA')),
  area text not null check (area in ('GENERAL', 'INVERSION', 'MUTUO_PISAO', 'WALLET', 'CUENTA_Y_DATOS', 'DATOS_PERSONALES', 'EDUCACION', 'OTRO')),
  subject text not null check (char_length(subject) between 5 and 140),
  description text not null check (char_length(description) between 20 and 4000),
  contact_name text not null check (char_length(contact_name) between 2 and 120),
  contact_email text not null check (contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(contact_email) <= 254),
  -- Optional link to the signed-in account; anonymised (not deleted) if the account is removed.
  user_id uuid references auth.users(id) on delete set null,
  data_treatment_accepted boolean not null check (data_treatment_accepted),
  privacy_notice_version text not null check (char_length(privacy_notice_version) between 1 and 40),
  access_code_hash text not null check (access_code_hash ~ '^[0-9a-f]{64}$'),
  source_hash text check (source_hash is null or source_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'RECIBIDO' check (status in ('RECIBIDO', 'EN_TRAMITE', 'RESUELTO', 'CERRADO')),
  response text check (response is null or char_length(response) between 10 and 4000),
  internal_note text check (internal_note is null or char_length(internal_note) <= 2000),
  response_target_at timestamptz not null,
  responded_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pqr_resolved_needs_response check (status not in ('RESUELTO') or (response is not null and responded_at is not null))
);
create index pqr_cases_status_idx on public.pqr_cases (status, created_at desc);
create index pqr_cases_email_idx on public.pqr_cases (lower(contact_email), created_at desc);
create index pqr_cases_source_idx on public.pqr_cases (source_hash, created_at desc) where source_hash is not null;
create index pqr_cases_user_idx on public.pqr_cases (user_id) where user_id is not null;

create table public.pqr_case_events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.pqr_cases(id) on delete restrict,
  from_status text,
  to_status text not null check (to_status in ('RECIBIDO', 'EN_TRAMITE', 'RESUELTO', 'CERRADO')),
  actor_id uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index pqr_case_events_case_idx on public.pqr_case_events (case_id, created_at);

create function public._pqr_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'pqr_case_events' then raise exception 'PQR_EVENTS_APPEND_ONLY'; end if;
  if tg_op = 'DELETE' then raise exception 'PQR_CASE_NOT_DELETABLE'; end if;
  if new.id <> old.id or new.radicado <> old.radicado or new.kind <> old.kind or new.area <> old.area
     or new.subject <> old.subject or new.description <> old.description or new.contact_email <> old.contact_email
     or new.contact_name <> old.contact_name or new.created_at <> old.created_at
     or new.access_code_hash <> old.access_code_hash or new.response_target_at <> old.response_target_at then
    raise exception 'PQR_CASE_FACTS_IMMUTABLE';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public._pqr_guard() from public, anon, authenticated, service_role;
create trigger pqr_cases_guard_trg before update or delete on public.pqr_cases
  for each row execute function public._pqr_guard();
create trigger pqr_case_events_guard_trg before update or delete on public.pqr_case_events
  for each row execute function public._pqr_guard();

alter table public.pqr_cases enable row level security;
alter table public.pqr_case_events enable row level security;
revoke all on public.pqr_cases, public.pqr_case_events from public, anon, authenticated, service_role;
revoke all on sequence public.pqr_radicado_seq from public, anon, authenticated, service_role;
-- No browser role reads these tables. The server reads the admin view with service_role.
grant select on public.pqr_cases, public.pqr_case_events to service_role;

-- Intake. Rate-limited per email (5 / 24h) and per network hash (10 / hour). Returns the radicado.
create function public.create_pqr_case_server(
  p_kind text, p_area text, p_subject text, p_description text, p_contact_name text, p_contact_email text,
  p_user_id uuid, p_privacy_notice_version text, p_access_code_hash text, p_source_hash text
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_radicado text;
  v_id uuid;
begin
  if p_contact_email is null then raise exception 'PQR_INVALID'; end if;
  if (select count(*) from public.pqr_cases where lower(contact_email) = lower(p_contact_email)
        and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'PQR_RATE_LIMIT';
  end if;
  if p_source_hash is not null and (select count(*) from public.pqr_cases where source_hash = p_source_hash
        and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'PQR_RATE_LIMIT';
  end if;
  v_radicado := 'PQR-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.pqr_radicado_seq')::text, 6, '0');
  insert into public.pqr_cases (radicado, kind, area, subject, description, contact_name, contact_email, user_id,
      data_treatment_accepted, privacy_notice_version, access_code_hash, source_hash, response_target_at)
  values (v_radicado, p_kind, p_area, btrim(p_subject), btrim(p_description), btrim(p_contact_name), btrim(p_contact_email),
      p_user_id, true, p_privacy_notice_version, p_access_code_hash, p_source_hash, now() + interval '15 days')
  returning id into v_id;
  insert into public.pqr_case_events (case_id, from_status, to_status) values (v_id, null, 'RECIBIDO');
  return v_radicado;
end;
$$;

-- Requester lookup: radicado + access code. Returns only what the requester is entitled to see.
create function public.lookup_pqr_case_server(p_radicado text, p_access_code_hash text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.pqr_cases%rowtype;
begin
  select * into c from public.pqr_cases where radicado = p_radicado and access_code_hash = p_access_code_hash;
  if not found then return null; end if;
  return jsonb_build_object(
    'radicado', c.radicado, 'kind', c.kind, 'area', c.area, 'status', c.status, 'response', c.response,
    'createdAt', c.created_at, 'responseTargetAt', c.response_target_at, 'respondedAt', c.responded_at,
    'history', (select coalesce(jsonb_agg(jsonb_build_object('status', e.to_status, 'at', e.created_at) order by e.created_at), '[]'::jsonb)
                from public.pqr_case_events e where e.case_id = c.id));
end;
$$;

-- Handling by SUPER_ADMIN. Allowed moves: RECIBIDO -> EN_TRAMITE | RESUELTO | CERRADO; EN_TRAMITE -> RESUELTO | CERRADO;
-- RESUELTO -> CERRADO | EN_TRAMITE (reopen). CERRADO is final. RESUELTO needs a response for the requester.
create function public.update_pqr_case_server(p_actor_user_id uuid, p_case_id uuid, p_status text, p_response text, p_internal_note text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.pqr_cases%rowtype;
  v_ok boolean;
begin
  if p_actor_user_id is null
     or not exists (select 1 from public.profiles p where p.id = p_actor_user_id and p.role = 'admin')
     or not exists (select 1 from public.investment_participant_profiles i where i.user_id = p_actor_user_id and i.investment_role = 'SUPER_ADMIN') then
    raise exception 'ADMIN_ACTOR_FORBIDDEN';
  end if;
  select * into c from public.pqr_cases where id = p_case_id for update;
  if not found then raise exception 'PQR_NOT_FOUND'; end if;
  v_ok := (c.status = 'RECIBIDO' and p_status in ('EN_TRAMITE', 'RESUELTO', 'CERRADO'))
       or (c.status = 'EN_TRAMITE' and p_status in ('RESUELTO', 'CERRADO'))
       or (c.status = 'RESUELTO' and p_status in ('CERRADO', 'EN_TRAMITE'));
  if p_status = c.status then v_ok := true; end if; -- note/response edit without a status change
  if not v_ok or c.status = 'CERRADO' then raise exception 'PQR_STATE_INVALID'; end if;
  if p_status = 'RESUELTO' and length(btrim(coalesce(p_response, c.response, ''))) < 10 then
    raise exception 'PQR_RESPONSE_REQUIRED';
  end if;
  update public.pqr_cases set
    status = p_status,
    response = coalesce(nullif(btrim(p_response), ''), response),
    internal_note = coalesce(nullif(btrim(p_internal_note), ''), internal_note),
    responded_at = case when p_status = 'RESUELTO' and responded_at is null then now() else responded_at end,
    closed_at = case when p_status = 'CERRADO' then now() else closed_at end
  where id = p_case_id;
  if p_status <> c.status then
    insert into public.pqr_case_events (case_id, from_status, to_status, actor_id) values (p_case_id, c.status, p_status, p_actor_user_id);
  end if;
  insert into public.admin_audit_log (admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'update_pqr_case', 'pqr_cases', p_case_id, jsonb_build_object('from', c.status, 'to', p_status));
  return jsonb_build_object('status', p_status);
end;
$$;

-- ======================= Part B: optional dual approval =======================
create table public.admin_dual_approval_gate (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  reason text,
  changed_by uuid references public.profiles(id),
  changed_at timestamptz not null default now(),
  check (not enabled or char_length(btrim(coalesce(reason, ''))) >= 10)
);
insert into public.admin_dual_approval_gate (singleton, enabled) values (true, false);

create table public.admin_approval_requests (
  id uuid primary key default gen_random_uuid(),
  -- Closed list; extended only by a new migration together with its server-side enforcement.
  action text not null check (action in ('PISAO_CONFIRM_PAYMENT', 'PISAO_PAY_INSTALLMENT', 'PISAO_SETTINGS')),
  target_id uuid not null,
  payload jsonb not null default '{}'::jsonb,
  reason text not null check (char_length(btrim(reason)) between 10 and 300),
  requested_by uuid not null references public.profiles(id),
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED', 'CONSUMED')),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or char_length(decision_note) <= 300),
  consumed_at timestamptz,
  expires_at timestamptz not null default now() + interval '24 hours',
  created_at timestamptz not null default now(),
  -- The approver can never be the requester, enforced by the database and not only by the application.
  constraint admin_approval_two_people check (decided_by is null or decided_by <> requested_by)
);
create index admin_approval_requests_status_idx on public.admin_approval_requests (status, created_at desc);

create function public._admin_approval_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'APPROVAL_NOT_DELETABLE'; end if;
  if new.id <> old.id or new.action <> old.action or new.target_id <> old.target_id or new.payload <> old.payload
     or new.requested_by <> old.requested_by or new.created_at <> old.created_at or new.expires_at <> old.expires_at then
    raise exception 'APPROVAL_FACTS_IMMUTABLE';
  end if;
  if old.status in ('REJECTED', 'CONSUMED') and new.status <> old.status then raise exception 'APPROVAL_FINAL'; end if;
  return new;
end;
$$;
revoke all on function public._admin_approval_guard() from public, anon, authenticated, service_role;
create trigger admin_approval_guard_trg before update or delete on public.admin_approval_requests
  for each row execute function public._admin_approval_guard();

alter table public.admin_dual_approval_gate enable row level security;
alter table public.admin_approval_requests enable row level security;
revoke all on public.admin_dual_approval_gate, public.admin_approval_requests from public, anon, authenticated, service_role;
grant select on public.admin_dual_approval_gate, public.admin_approval_requests to service_role;

-- Internal: the investment role of an active admin profile, or null.
create function public._admin_role_of(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select i.investment_role::text
    from public.profiles p join public.investment_participant_profiles i on i.user_id = p.id
   where p.id = p_user and p.role = 'admin'
$$;
revoke all on function public._admin_role_of(uuid) from public, anon, authenticated, service_role;

-- Turning the gate ON requires a SUPER_ADMIN and at least one OTHER eligible approver, so it can never lock out the only
-- administrator. Turning it OFF is always allowed to a SUPER_ADMIN (break-glass) and is audited.
create function public.set_dual_approval_gate_server(p_actor_user_id uuid, p_enabled boolean, p_reason text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_actor_user_id is null or p_enabled is null or public._admin_role_of(p_actor_user_id) is distinct from 'SUPER_ADMIN' then
    raise exception 'ADMIN_ACTOR_FORBIDDEN';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 10 then raise exception 'APPROVAL_REASON_REQUIRED'; end if;
  if p_enabled and not exists (
      select 1 from public.profiles p join public.investment_participant_profiles i on i.user_id = p.id
       where p.role = 'admin' and i.investment_role in ('SUPER_ADMIN', 'FINANCE_ADMIN') and p.id <> p_actor_user_id) then
    raise exception 'APPROVAL_NEEDS_SECOND_APPROVER';
  end if;
  update public.admin_dual_approval_gate
     set enabled = p_enabled, reason = btrim(p_reason), changed_by = p_actor_user_id, changed_at = now() where singleton;
  insert into public.admin_audit_log (admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'set_dual_approval_gate', 'admin_dual_approval_gate', '00000000-0000-0000-0000-000000000189'::uuid,
          jsonb_build_object('enabled', p_enabled, 'reason', btrim(p_reason)));
  return jsonb_build_object('enabled', p_enabled);
end;
$$;

create function public.request_admin_approval_server(p_actor_user_id uuid, p_action text, p_target uuid, p_payload jsonb, p_reason text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if p_actor_user_id is null or public._admin_role_of(p_actor_user_id) is distinct from 'SUPER_ADMIN' then
    raise exception 'ADMIN_ACTOR_FORBIDDEN';
  end if;
  if not (select enabled from public.admin_dual_approval_gate where singleton) then raise exception 'APPROVAL_GATE_OFF'; end if;
  if (select count(*) from public.admin_approval_requests
       where requested_by = p_actor_user_id and status in ('PENDING', 'APPROVED') and expires_at > now()) >= 20 then
    raise exception 'APPROVAL_TOO_MANY_OPEN';
  end if;
  insert into public.admin_approval_requests (action, target_id, payload, reason, requested_by)
  values (p_action, p_target, coalesce(p_payload, '{}'::jsonb), p_reason, p_actor_user_id) returning id into v_id;
  insert into public.admin_audit_log (admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'request_admin_approval', 'admin_approval_requests', v_id, jsonb_build_object('action', p_action, 'target', p_target));
  return v_id;
end;
$$;

create function public.decide_admin_approval_server(p_actor_user_id uuid, p_request_id uuid, p_approve boolean, p_note text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.admin_approval_requests%rowtype;
begin
  if p_actor_user_id is null or p_approve is null
     or public._admin_role_of(p_actor_user_id) not in ('SUPER_ADMIN', 'FINANCE_ADMIN') then
    raise exception 'ADMIN_ACTOR_FORBIDDEN';
  end if;
  select * into r from public.admin_approval_requests where id = p_request_id for update;
  if not found then raise exception 'APPROVAL_NOT_FOUND'; end if;
  if r.requested_by = p_actor_user_id then raise exception 'APPROVAL_SELF_FORBIDDEN'; end if;
  if r.status <> 'PENDING' or r.expires_at <= now() then raise exception 'APPROVAL_STATE_INVALID'; end if;
  update public.admin_approval_requests
     set status = case when p_approve then 'APPROVED' else 'REJECTED' end,
         decided_by = p_actor_user_id, decided_at = now(), decision_note = nullif(btrim(p_note), '')
   where id = p_request_id;
  insert into public.admin_audit_log (admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, case when p_approve then 'approve_admin_approval' else 'reject_admin_approval' end,
          'admin_approval_requests', p_request_id, jsonb_build_object('action', r.action, 'target', r.target_id));
  return jsonb_build_object('status', case when p_approve then 'APPROVED' else 'REJECTED' end);
end;
$$;

-- One-shot consumption by the original requester, only for exactly the approved action, target and payload.
create function public.consume_admin_approval_server(p_actor_user_id uuid, p_request_id uuid, p_action text, p_target uuid, p_payload jsonb)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  update public.admin_approval_requests
     set status = 'CONSUMED', consumed_at = now()
   where id = p_request_id and status = 'APPROVED' and expires_at > now()
     and requested_by = p_actor_user_id and action = p_action and target_id = p_target
     and payload = coalesce(p_payload, '{}'::jsonb)
  returning id into v_id;
  if v_id is null then raise exception 'APPROVAL_INVALID'; end if;
  insert into public.admin_audit_log (admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'consume_admin_approval', 'admin_approval_requests', v_id, jsonb_build_object('action', p_action, 'target', p_target));
  return true;
end;
$$;

-- Server-only privileges for every callable function above.
revoke all on function public.create_pqr_case_server(text, text, text, text, text, text, uuid, text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.lookup_pqr_case_server(text, text) from public, anon, authenticated, service_role;
revoke all on function public.update_pqr_case_server(uuid, uuid, text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.set_dual_approval_gate_server(uuid, boolean, text) from public, anon, authenticated, service_role;
revoke all on function public.request_admin_approval_server(uuid, text, uuid, jsonb, text) from public, anon, authenticated, service_role;
revoke all on function public.decide_admin_approval_server(uuid, uuid, boolean, text) from public, anon, authenticated, service_role;
revoke all on function public.consume_admin_approval_server(uuid, uuid, text, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.create_pqr_case_server(text, text, text, text, text, text, uuid, text, text, text) to service_role;
grant execute on function public.lookup_pqr_case_server(text, text) to service_role;
grant execute on function public.update_pqr_case_server(uuid, uuid, text, text, text) to service_role;
grant execute on function public.set_dual_approval_gate_server(uuid, boolean, text) to service_role;
grant execute on function public.request_admin_approval_server(uuid, text, uuid, jsonb, text) to service_role;
grant execute on function public.decide_admin_approval_server(uuid, uuid, boolean, text) to service_role;
grant execute on function public.consume_admin_approval_server(uuid, uuid, text, uuid, jsonb) to service_role;

comment on table public.pqr_cases is 'Public PQR intake. Requester sees status by radicado + access code only; contact data is never exposed to browser roles.';
comment on table public.admin_approval_requests is 'Dual-approval workflow. Dormant until admin_dual_approval_gate.enabled is set by a SUPER_ADMIN.';
