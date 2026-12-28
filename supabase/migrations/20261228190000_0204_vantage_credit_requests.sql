-- 0204: Crédito Vantage (libranza) - persisted study requests.
--
-- CTG One Technology promotes credit granted and collected by Vantage Libranza Plus. This migration only
-- records the user's consented STUDY REQUEST and its internal workflow. It never moves money, never writes to
-- the Saldo CTG ledger/wallet, CTGO or any provider, and never records a disbursement: Vantage disburses and
-- collects by payroll deduction. Ships OFF (vantage_credit_settings.enabled = false).
--
-- Rules enforced in SQL (fail closed):
--  * only KYC-verified users; one open request (REQUESTED / IN_STUDY) per user;
--  * a declared garnishment is never stored: the request is refused;
--  * docentes must declare appointment by contest;
--  * a request needs the applicant's full name and 5 documents uploaded FOR THIS REQUEST (both sides of the ID
--    card and the 3 latest pay slips), even if the user already passed KYC; documents live in a private bucket,
--    are tied to the request on submit and are immutable afterwards;
--  * amount is an integer number of COP pesos, 1..150,000,000 (the "up to" cap is subject to the study);
--  * consent text is hashed and snapshotted; facts are append-only, rows are never deleted;
--  * status changes are made only by a SUPER_ADMIN through service_role functions and are audited.
-- Credit pricing and repayment schedules are deliberately not modelled here: they belong to Vantage.

create table public.vantage_credit_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  consent_version text not null default 'VANTAGE-CONSENT-v1',
  reason text check (reason is null or char_length(reason) <= 500),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  constraint vantage_credit_enabled_needs_reason check (not enabled or char_length(btrim(coalesce(reason, ''))) >= 10)
);
insert into public.vantage_credit_settings (id) values (true);

create table public.vantage_credit_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  full_name text not null check (char_length(btrim(full_name)) between 5 and 120),
  profile_kind text not null check (profile_kind in ('PENSIONADO', 'DOCENTE')),
  entity text not null check (char_length(btrim(entity)) between 2 and 80),
  appointed_by_contest boolean,
  has_other_credits boolean not null,
  portfolio_purchase_requested boolean not null,
  requested_amount_cop bigint not null check (requested_amount_cop between 1 and 150000000),
  contact_phone text not null check (contact_phone ~ '^[0-9]{10}$'),
  status text not null default 'REQUESTED' check (status in ('REQUESTED', 'IN_STUDY', 'APPROVED', 'REJECTED', 'CANCELLED')),
  consent_version text not null,
  consent_sha256 text not null check (consent_sha256 ~ '^[0-9a-f]{64}$'),
  consent_snapshot text not null check (char_length(consent_snapshot) between 50 and 20000),
  accepted_at timestamptz not null default now(),
  accepted_ip text check (accepted_ip is null or char_length(accepted_ip) <= 64),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 100),
  study_reference text check (study_reference is null or char_length(study_reference) <= 120),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or char_length(decision_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key),
  constraint vantage_docente_needs_contest check (profile_kind <> 'DOCENTE' or appointed_by_contest is true),
  constraint vantage_portfolio_follows_declaration check (portfolio_purchase_requested = has_other_credits),
  constraint vantage_decided_fields check (
    status not in ('APPROVED', 'REJECTED') or (decided_by is not null and decided_at is not null and char_length(btrim(coalesce(decision_note, ''))) >= 10))
);
create index vantage_credit_requests_user_idx on public.vantage_credit_requests (user_id, created_at desc);
create index vantage_credit_requests_queue_idx on public.vantage_credit_requests (status, created_at desc);
create unique index vantage_one_open_request_per_user
  on public.vantage_credit_requests (user_id) where status in ('REQUESTED', 'IN_STUDY');

create or replace function private.vantage_credit_request_guard()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'vantage credit requests are append-only; cancel instead of deleting';
  end if;
  if new.user_id <> old.user_id or new.full_name <> old.full_name or new.profile_kind <> old.profile_kind or new.entity <> old.entity
     or new.appointed_by_contest is distinct from old.appointed_by_contest or new.has_other_credits <> old.has_other_credits
     or new.requested_amount_cop <> old.requested_amount_cop or new.contact_phone <> old.contact_phone
     or new.consent_sha256 <> old.consent_sha256 or new.consent_snapshot <> old.consent_snapshot
     or new.consent_version <> old.consent_version or new.accepted_at <> old.accepted_at or new.created_at <> old.created_at then
    raise exception 'vantage credit request facts are immutable';
  end if;
  if old.status in ('APPROVED', 'REJECTED', 'CANCELLED') and new.status <> old.status then
    raise exception 'vantage credit request is in a terminal state';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.vantage_credit_request_guard() from public, anon, authenticated, service_role;
create trigger vantage_credit_request_guard_trg
  before update or delete on public.vantage_credit_requests
  for each row execute function private.vantage_credit_request_guard();


-- ---------------------------------------------------------------- required documents (private bucket)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vantage-credit-documents', 'vantage-credit-documents', false, 8388608,
        array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;
-- No storage.objects policy is created for this bucket: browser roles cannot read or write it. Only the server
-- (service_role) stores files, and admins read them through short-lived signed URLs that are audited.

create table public.vantage_credit_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  request_id uuid references public.vantage_credit_requests(id) on delete restrict,
  kind text not null check (kind in ('CEDULA_FRENTE', 'CEDULA_REVERSO', 'DESPRENDIBLE_1', 'DESPRENDIBLE_2', 'DESPRENDIBLE_3')),
  storage_path text not null check (char_length(storage_path) between 10 and 300),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes integer not null check (size_bytes between 1 and 8388608),
  original_name text check (original_name is null or char_length(original_name) <= 180),
  created_at timestamptz not null default now()
);
-- One pending (not yet submitted) document per user and slot.
create unique index vantage_documents_one_pending_per_slot on public.vantage_credit_documents (user_id, kind) where request_id is null;
create unique index vantage_documents_one_per_request_slot on public.vantage_credit_documents (request_id, kind) where request_id is not null;
create index vantage_documents_request_idx on public.vantage_credit_documents (request_id);

create or replace function private.vantage_credit_document_guard()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if tg_op = 'DELETE' then
    if old.request_id is not null then raise exception 'submitted vantage documents are append-only'; end if;
    return old;
  end if;
  if old.request_id is not null then raise exception 'submitted vantage documents are immutable'; end if;
  if new.user_id <> old.user_id or new.kind <> old.kind or new.storage_path <> old.storage_path
     or new.sha256 <> old.sha256 or new.mime <> old.mime or new.size_bytes <> old.size_bytes or new.created_at <> old.created_at then
    raise exception 'vantage document facts are immutable';
  end if;
  return new;
end;
$$;
revoke all on function private.vantage_credit_document_guard() from public, anon, authenticated, service_role;
create trigger vantage_credit_document_guard_trg
  before update or delete on public.vantage_credit_documents
  for each row execute function private.vantage_credit_document_guard();

-- ---------------------------------------------------------------- server functions (service_role only)

create function public.vantage_credit_set_settings_server(p_actor_user_id uuid, p_enabled boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_enabled is null then raise exception 'VANTAGE_SETTINGS_INVALID'; end if;
  if p_enabled and length(btrim(coalesce(p_reason, ''))) < 10 then raise exception 'VANTAGE_REASON_REQUIRED'; end if;
  update public.vantage_credit_settings
     set enabled = p_enabled, reason = nullif(left(btrim(coalesce(p_reason, '')), 500), ''),
         updated_by = p_actor_user_id, updated_at = now()
   where id;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'set_vantage_credit_settings', 'vantage_credit_settings',
          '00000000-0000-0000-0000-000000000204'::uuid, jsonb_build_object('enabled', p_enabled, 'reason', p_reason));
  return jsonb_build_object('enabled', p_enabled);
end $$;

create function public.vantage_credit_attach_document_server(
  p_user_id uuid, p_kind text, p_storage_path text, p_sha256 text, p_mime text, p_size_bytes integer, p_original_name text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_settings public.vantage_credit_settings;
  v_old public.vantage_credit_documents;
  v_row public.vantage_credit_documents;
begin
  if p_user_id is null then raise exception 'VANTAGE_REQUEST_INVALID'; end if;
  perform pg_advisory_xact_lock(hashtextextended('vantage_credit:' || p_user_id::text, 0));
  select * into v_settings from public.vantage_credit_settings where id;
  if not coalesce(v_settings.enabled, false) then raise exception 'VANTAGE_DISABLED'; end if;
  if not exists (select 1 from public.profiles p where p.id = p_user_id and p.kyc_status = 'verified') then
    raise exception 'VANTAGE_KYC_REQUIRED';
  end if;
  if exists (select 1 from public.vantage_credit_requests where user_id = p_user_id and status in ('REQUESTED', 'IN_STUDY')) then
    raise exception 'VANTAGE_OPEN_REQUEST';
  end if;
  if p_kind not in ('CEDULA_FRENTE', 'CEDULA_REVERSO', 'DESPRENDIBLE_1', 'DESPRENDIBLE_2', 'DESPRENDIBLE_3')
     or p_sha256 !~ '^[0-9a-f]{64}$' or p_mime not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
     or p_size_bytes is null or p_size_bytes not between 1 and 8388608
     or p_storage_path is null or left(p_storage_path, char_length(p_user_id::text) + 1) <> p_user_id::text || '/' then
    raise exception 'VANTAGE_REQUEST_INVALID';
  end if;
  -- Replacing a pending slot returns the previous path so the caller can delete the orphaned file.
  select * into v_old from public.vantage_credit_documents where user_id = p_user_id and kind = p_kind and request_id is null for update;
  if found then delete from public.vantage_credit_documents where id = v_old.id; end if;
  insert into public.vantage_credit_documents(user_id, kind, storage_path, sha256, mime, size_bytes, original_name)
  values (p_user_id, p_kind, p_storage_path, p_sha256, p_mime, p_size_bytes, left(p_original_name, 180))
  returning * into v_row;
  return jsonb_build_object('id', v_row.id, 'kind', v_row.kind,
    'replacedPath', case when v_old.id is not null and v_old.storage_path <> p_storage_path then v_old.storage_path else null end);
end $$;

create function public.vantage_credit_request_server(
  p_user_id uuid, p_full_name text, p_profile_kind text, p_entity text, p_appointed_by_contest boolean, p_has_garnishments boolean,
  p_has_other_credits boolean, p_amount_cop bigint, p_contact_phone text, p_consent_version text,
  p_consent_sha256 text, p_consent_snapshot text, p_accepted_ip text, p_idempotency_key text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_settings public.vantage_credit_settings;
  v_existing public.vantage_credit_requests;
  v_row public.vantage_credit_requests;
begin
  if p_user_id is null or p_idempotency_key is null or char_length(p_idempotency_key) not between 8 and 100 then
    raise exception 'VANTAGE_IDEMPOTENCY_REQUIRED';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('vantage_credit:' || p_user_id::text, 0));
  select * into v_existing from public.vantage_credit_requests where user_id = p_user_id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('id', v_existing.id, 'status', v_existing.status, 'replayed', true);
  end if;
  select * into v_settings from public.vantage_credit_settings where id;
  if not coalesce(v_settings.enabled, false) or v_settings.consent_version is distinct from p_consent_version then
    raise exception 'VANTAGE_DISABLED';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user_id and p.kyc_status = 'verified') then
    raise exception 'VANTAGE_KYC_REQUIRED';
  end if;
  if p_profile_kind not in ('PENSIONADO', 'DOCENTE') or p_has_garnishments is null or p_has_other_credits is null
     or p_amount_cop is null or p_amount_cop < 1 or p_amount_cop > 150000000
     or p_contact_phone !~ '^[0-9]{10}$' or p_consent_sha256 !~ '^[0-9a-f]{64}$'
     or char_length(coalesce(p_consent_snapshot, '')) < 50 or char_length(btrim(coalesce(p_entity, ''))) not between 2 and 80
     or char_length(btrim(coalesce(p_full_name, ''))) not between 5 and 120 then
    raise exception 'VANTAGE_REQUEST_INVALID';
  end if;
  if p_has_garnishments then raise exception 'VANTAGE_GARNISHMENT_BLOCKED'; end if;
  if p_profile_kind = 'DOCENTE' and p_appointed_by_contest is not true then raise exception 'VANTAGE_CONTEST_REQUIRED'; end if;
  if exists (select 1 from public.vantage_credit_requests where user_id = p_user_id and status in ('REQUESTED', 'IN_STUDY')) then
    raise exception 'VANTAGE_OPEN_REQUEST';
  end if;
  if (select count(distinct kind) from public.vantage_credit_documents where user_id = p_user_id and request_id is null) <> 5 then
    raise exception 'VANTAGE_DOCUMENTS_REQUIRED';
  end if;
  insert into public.vantage_credit_requests(
    user_id, full_name, profile_kind, entity, appointed_by_contest, has_other_credits, portfolio_purchase_requested,
    requested_amount_cop, contact_phone, consent_version, consent_sha256, consent_snapshot, accepted_ip, idempotency_key)
  values (p_user_id, btrim(p_full_name), p_profile_kind, btrim(p_entity), case when p_profile_kind = 'DOCENTE' then true else null end,
          p_has_other_credits, p_has_other_credits, p_amount_cop, p_contact_phone, p_consent_version,
          p_consent_sha256, p_consent_snapshot, left(p_accepted_ip, 64), p_idempotency_key)
  returning * into v_row;
  update public.vantage_credit_documents set request_id = v_row.id where user_id = p_user_id and request_id is null;
  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'replayed', false);
end $$;

create function public.vantage_credit_cancel_server(p_user_id uuid, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.vantage_credit_requests;
begin
  perform pg_advisory_xact_lock(hashtextextended('vantage_credit:' || p_user_id::text, 0));
  select * into v_row from public.vantage_credit_requests where id = p_request_id and user_id = p_user_id for update;
  if not found then raise exception 'VANTAGE_NOT_FOUND'; end if;
  if v_row.status = 'CANCELLED' then return jsonb_build_object('id', v_row.id, 'status', 'CANCELLED', 'replayed', true); end if;
  if v_row.status not in ('REQUESTED', 'IN_STUDY') then raise exception 'VANTAGE_STATE_INVALID'; end if;
  update public.vantage_credit_requests set status = 'CANCELLED' where id = v_row.id;
  return jsonb_build_object('id', v_row.id, 'status', 'CANCELLED', 'replayed', false);
end $$;

-- SUPER_ADMIN moves a request through the study. APPROVED/REJECTED are terminal and need a written note.
-- p_study_reference is the study/application reference of Vantage, if any (free text, not a provider confirmation).
create function public.vantage_credit_decide_server(
  p_actor_user_id uuid, p_request_id uuid, p_new_status text, p_note text, p_study_reference text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.vantage_credit_requests;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_new_status not in ('IN_STUDY', 'APPROVED', 'REJECTED') then raise exception 'VANTAGE_STATE_INVALID'; end if;
  if p_new_status in ('APPROVED', 'REJECTED') and length(btrim(coalesce(p_note, ''))) < 10 then
    raise exception 'VANTAGE_NOTE_REQUIRED';
  end if;
  select * into v_row from public.vantage_credit_requests where id = p_request_id for update;
  if not found then raise exception 'VANTAGE_NOT_FOUND'; end if;
  if v_row.status = p_new_status then return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'replayed', true); end if;
  if v_row.status not in ('REQUESTED', 'IN_STUDY') or (p_new_status = 'IN_STUDY' and v_row.status <> 'REQUESTED') then
    raise exception 'VANTAGE_STATE_INVALID';
  end if;
  update public.vantage_credit_requests
     set status = p_new_status,
         study_reference = coalesce(nullif(left(btrim(coalesce(p_study_reference, '')), 120), ''), study_reference),
         decision_note = nullif(left(btrim(coalesce(p_note, '')), 500), ''),
         decided_by = case when p_new_status = 'IN_STUDY' then null else p_actor_user_id end,
         decided_at = case when p_new_status = 'IN_STUDY' then null else now() end
   where id = v_row.id;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'vantage_credit_decide', 'vantage_credit_requests', v_row.id,
          jsonb_build_object('from', v_row.status, 'to', p_new_status, 'note', btrim(coalesce(p_note, '')), 'study_reference', p_study_reference));
  return jsonb_build_object('id', v_row.id, 'status', p_new_status, 'replayed', false);
end $$;

-- ---------------------------------------------------------------- privileges
alter table public.vantage_credit_settings enable row level security;
alter table public.vantage_credit_requests enable row level security;
alter table public.vantage_credit_documents enable row level security;
revoke all on table public.vantage_credit_settings, public.vantage_credit_requests, public.vantage_credit_documents from public, anon, authenticated, service_role;
grant select on public.vantage_credit_settings to service_role;
grant select on public.vantage_credit_requests to service_role;
grant select on public.vantage_credit_documents to service_role;

revoke all on function public.vantage_credit_set_settings_server(uuid, boolean, text) from public, anon, authenticated, service_role;
revoke all on function public.vantage_credit_request_server(uuid, text, text, text, boolean, boolean, boolean, bigint, text, text, text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.vantage_credit_attach_document_server(uuid, text, text, text, text, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.vantage_credit_attach_document_server(uuid, text, text, text, text, integer, text) to service_role;
revoke all on function public.vantage_credit_cancel_server(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.vantage_credit_decide_server(uuid, uuid, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.vantage_credit_set_settings_server(uuid, boolean, text) to service_role;
grant execute on function public.vantage_credit_request_server(uuid, text, text, text, boolean, boolean, boolean, bigint, text, text, text, text, text, text) to service_role;
grant execute on function public.vantage_credit_cancel_server(uuid, uuid) to service_role;
grant execute on function public.vantage_credit_decide_server(uuid, uuid, text, text, text) to service_role;

comment on table public.vantage_credit_requests is
  'Consented study requests for Vantage Libranza Plus credit promoted by CTG One. OFF by default; never moves money and never records a disbursement.';
