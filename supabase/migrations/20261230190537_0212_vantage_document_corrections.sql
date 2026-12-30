-- 0212: supervised documentary corrections before internal approval.
-- Original documents and submitted revisions are immutable. All versions use the
-- existing private bucket and retention worker; no document is sent to Vantage.
alter table public.vantage_credit_documents add column revision integer not null default 0
  check (revision between 0 and 5 and (request_id is not null or revision = 0));
drop index public.vantage_documents_one_per_request_slot;
create unique index vantage_documents_one_per_request_slot
  on public.vantage_credit_documents(request_id,kind,revision) where request_id is not null;

create table private.vantage_credit_document_corrections (
  id uuid primary key,
  request_id uuid not null references public.vantage_credit_requests(id) on delete cascade,
  kind text not null check(kind in ('CEDULA_FRENTE','CEDULA_REVERSO','DESPRENDIBLE_1','DESPRENDIBLE_2','DESPRENDIBLE_3')),
  revision integer not null check(revision between 1 and 5),
  reason text not null check(reason in ('ILLEGIBLE','INCOMPLETE','OUTDATED','INCORRECT')),
  status text not null default 'OPEN' check(status in ('OPEN','SUBMITTED','ACCEPTED','REJECTED','WITHDRAWN')),
  requested_at timestamptz not null default now(),
  due_at timestamptz not null default now()+interval '7 days',
  submitted_at timestamptz,
  decided_at timestamptz,
  unique(request_id,kind,revision)
);
alter table private.vantage_credit_document_corrections enable row level security;
revoke all on table private.vantage_credit_document_corrections from public, anon, authenticated, service_role;
create unique index vantage_correction_active_slot on private.vantage_credit_document_corrections(request_id,kind)
  where status in ('OPEN','SUBMITTED');

-- Reuse the privacy-preserving transactional notification outbox. One event per
-- correction and transition. No file, reason, decision or contact data in email.
alter table public.vantage_credit_email_outbox
  drop constraint vantage_credit_email_outbox_event_type_check,
  add constraint vantage_credit_email_outbox_event_type_check check (
    event_type in ('REQUESTED','IN_STUDY','APPROVED','REJECTED')
    or event_type ~ '^PROVIDER_UPDATE_([1-9]|[12][0-9]|30)$'
    or event_type ~ '^CORRECTION_(OPEN|SUBMITTED|ACCEPTED|REJECTED|WITHDRAWN)_[0-9a-f-]{36}$'
  );
alter table public.vantage_credit_email_outbox
  drop constraint vantage_email_audience_event,
  add constraint vantage_email_audience_event check (audience = 'APPLICANT' or event_type = 'REQUESTED'
    or event_type ~ '^CORRECTION_SUBMITTED_[0-9a-f-]{36}$');

create function private.vantage_correction_notice()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='UPDATE' and new.status=old.status then return new; end if;
  if new.status='SUBMITTED' then
    insert into public.vantage_credit_email_outbox(request_id,event_type,audience,recipient_user_id)
    select new.request_id,'CORRECTION_SUBMITTED_'||new.id::text,'ADMIN',a.user_id
    from public.investment_participant_profiles a join public.profiles p on p.id=a.user_id
    where a.investment_role='SUPER_ADMIN' and p.role='admin'
    on conflict(request_id,event_type,recipient_user_id) do nothing;
  else
    insert into public.vantage_credit_email_outbox(request_id,event_type,audience,recipient_user_id)
    select r.id,'CORRECTION_'||new.status||'_'||new.id::text,'APPLICANT',r.user_id
    from public.vantage_credit_requests r where r.id=new.request_id
    on conflict(request_id,event_type,recipient_user_id) do nothing;
  end if;
  return new;
end $$;
revoke all on function private.vantage_correction_notice() from public,anon,authenticated,service_role;
create trigger vantage_correction_notice after insert or update of status on private.vantage_credit_document_corrections
  for each row execute function private.vantage_correction_notice();

-- Only the highest explicitly accepted version of each slot is effective.
-- Pending/rejected/withdrawn versions never replace a valid original.
create function private.vantage_credit_effective_documents(p_request_id uuid)
returns setof public.vantage_credit_documents language sql stable set search_path = '' as $$
  select distinct on (d.kind) d.*
  from public.vantage_credit_documents d
  where d.request_id=p_request_id and (d.revision=0 or exists(
    select 1 from private.vantage_credit_document_corrections c where c.request_id=d.request_id
      and c.kind=d.kind and c.revision=d.revision and c.status='ACCEPTED'
  )) order by d.kind,d.revision desc
$$;
revoke all on function private.vantage_credit_effective_documents(uuid) from public,anon,authenticated,service_role;

create function private.vantage_credit_has_unresolved_corrections(p_request_id uuid)
returns boolean language sql stable set search_path = '' as $$
 select exists(select 1 from (
   select distinct on (kind) status from private.vantage_credit_document_corrections
   where request_id=p_request_id order by kind,revision desc
 ) latest where latest.status in ('OPEN','SUBMITTED','REJECTED'))
$$;
revoke all on function private.vantage_credit_has_unresolved_corrections(uuid) from public,anon,authenticated,service_role;

-- Locking the parent serializes corrections against study decisions and cancellation.
create function private.vantage_correction_approval_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status='APPROVED' and old.status is distinct from new.status
     and private.vantage_credit_has_unresolved_corrections(old.id) then
    raise exception 'VANTAGE_CORRECTION_PENDING';
  end if;
  return new;
end $$;
revoke all on function private.vantage_correction_approval_guard() from public,anon,authenticated,service_role;
create trigger vantage_correction_approval_guard before update of status on public.vantage_credit_requests
 for each row execute function private.vantage_correction_approval_guard();

create function public.vantage_credit_open_correction_server(
  p_actor_user_id uuid,p_request_id uuid,p_correction_id uuid,p_kind text,p_reason text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.vantage_credit_requests; c private.vantage_credit_document_corrections; v_revision integer;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_correction_id is null or p_kind is null or p_kind not in ('CEDULA_FRENTE','CEDULA_REVERSO','DESPRENDIBLE_1','DESPRENDIBLE_2','DESPRENDIBLE_3')
     or p_reason is null or p_reason not in ('ILLEGIBLE','INCOMPLETE','OUTDATED','INCORRECT') then raise exception 'VANTAGE_CORRECTION_INVALID'; end if;
  select * into r from public.vantage_credit_requests where id=p_request_id for update;
  if not found then raise exception 'VANTAGE_NOT_FOUND'; end if;
  select * into c from private.vantage_credit_document_corrections where id=p_correction_id;
  if found then
    if c.request_id=r.id and c.kind=p_kind and c.reason=p_reason then return jsonb_build_object('id',c.id,'replayed',true); end if;
    raise exception 'VANTAGE_CORRECTION_CONFLICT';
  end if;
  if r.status not in ('REQUESTED','IN_STUDY') or r.created_at < now()-interval '1 year' then raise exception 'VANTAGE_CORRECTION_CONFLICT'; end if;
  if not exists(select 1 from public.vantage_credit_documents where request_id=r.id and kind=p_kind and revision=0 and user_id=r.user_id)
     or exists(select 1 from private.vantage_credit_document_corrections where request_id=r.id and kind=p_kind and status in ('OPEN','SUBMITTED')) then
    raise exception 'VANTAGE_CORRECTION_CONFLICT';
  end if;
  select coalesce(max(revision),0)+1 into v_revision from private.vantage_credit_document_corrections where request_id=r.id and kind=p_kind;
  if v_revision>5 then raise exception 'VANTAGE_CORRECTION_LIMIT'; end if;
  insert into private.vantage_credit_document_corrections(id,request_id,kind,revision,reason)
    values(p_correction_id,r.id,p_kind,v_revision,p_reason);
  insert into public.admin_audit_log(admin_id,action,target_table,target_id,details)
    values(p_actor_user_id,'vantage_correction_open','vantage_credit_document_corrections',p_correction_id,jsonb_build_object('revision',v_revision));
  return jsonb_build_object('id',p_correction_id,'replayed',false);
end $$;

-- Reserve immutable metadata BEFORE storage writes, so even interrupted uploads
-- have a path discoverable by the existing retention worker. Only the owner can
-- reserve, with verified KYC; retries must use the exact same bytes.
create function public.vantage_credit_reserve_correction_server(
  p_user_id uuid,p_correction_id uuid,p_sha256 text,p_mime text,p_size_bytes integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.vantage_credit_requests; c private.vantage_credit_document_corrections; d public.vantage_credit_documents; v_path text; v_extension text;
begin
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_size_bytes is null or p_size_bytes not between 1 and 8388608 then raise exception 'VANTAGE_CORRECTION_INVALID'; end if;
  v_extension:=case p_mime when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' when 'application/pdf' then 'pdf' else null end;
  if v_extension is null then raise exception 'VANTAGE_CORRECTION_INVALID'; end if;
  select rr.* into r from public.vantage_credit_requests rr join private.vantage_credit_document_corrections cc on cc.request_id=rr.id
    where cc.id=p_correction_id and rr.user_id=p_user_id for update of rr;
  if not found then raise exception 'VANTAGE_NOT_FOUND'; end if;
  select * into c from private.vantage_credit_document_corrections where id=p_correction_id;
  if r.status not in ('REQUESTED','IN_STUDY') or r.created_at < now()-interval '1 year'+interval '1 hour' or c.status not in ('OPEN','SUBMITTED') then raise exception 'VANTAGE_CORRECTION_CONFLICT'; end if;
  if not exists(select 1 from public.profiles where id=p_user_id and kyc_status='verified') then raise exception 'VANTAGE_KYC_REQUIRED'; end if;
  select * into d from public.vantage_credit_documents where request_id=r.id and kind=c.kind and revision=c.revision;
  v_path:=p_user_id::text||'/'||c.kind||'/correction-'||c.id::text||'-'||p_sha256||'.'||v_extension;
  if found then
    if d.sha256<>p_sha256 or d.mime<>p_mime or d.size_bytes<>p_size_bytes or d.storage_path<>v_path then raise exception 'VANTAGE_CORRECTION_FILE_LOCKED'; end if;
  else
    if c.status<>'OPEN' then raise exception 'VANTAGE_CORRECTION_CONFLICT'; end if;
    insert into public.vantage_credit_documents(user_id,request_id,kind,revision,storage_path,sha256,mime,size_bytes)
     values(p_user_id,r.id,c.kind,c.revision,v_path,p_sha256,p_mime,p_size_bytes);
  end if;
  return jsonb_build_object('path',v_path,'submitted',c.status='SUBMITTED');
end $$;

create function public.vantage_credit_submit_correction_server(p_user_id uuid,p_correction_id uuid,p_sha256 text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.vantage_credit_requests; c private.vantage_credit_document_corrections; d public.vantage_credit_documents;
begin
  select rr.* into r from public.vantage_credit_requests rr join private.vantage_credit_document_corrections cc on cc.request_id=rr.id
    where cc.id=p_correction_id and rr.user_id=p_user_id for update of rr;
  if not found then raise exception 'VANTAGE_NOT_FOUND'; end if;
  select * into c from private.vantage_credit_document_corrections where id=p_correction_id;
  if r.status not in ('REQUESTED','IN_STUDY') or r.created_at < now()-interval '1 year' or c.status not in ('OPEN','SUBMITTED') then raise exception 'VANTAGE_CORRECTION_CONFLICT'; end if;
  if not exists(select 1 from public.profiles where id=p_user_id and kyc_status='verified') then raise exception 'VANTAGE_KYC_REQUIRED'; end if;
  select * into d from public.vantage_credit_documents where request_id=r.id and kind=c.kind and revision=c.revision and user_id=p_user_id;
  if not found or d.sha256 is distinct from p_sha256 or not exists(select 1 from storage.objects where bucket_id='vantage-credit-documents' and name=d.storage_path) then
    raise exception 'VANTAGE_CORRECTION_FILE_MISSING';
  end if;
  if c.status='SUBMITTED' then return jsonb_build_object('id',c.id,'replayed',true); end if;
  update private.vantage_credit_document_corrections set status='SUBMITTED',submitted_at=now() where id=c.id;
  return jsonb_build_object('id',c.id,'replayed',false);
end $$;

create function public.vantage_credit_review_correction_server(p_actor_user_id uuid,p_correction_id uuid,p_decision text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.vantage_credit_requests; c private.vantage_credit_document_corrections; d public.vantage_credit_documents;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_decision is null or p_decision not in ('ACCEPTED','REJECTED','WITHDRAWN') then raise exception 'VANTAGE_CORRECTION_INVALID'; end if;
  select rr.* into r from public.vantage_credit_requests rr join private.vantage_credit_document_corrections cc on cc.request_id=rr.id
    where cc.id=p_correction_id for update of rr;
  if not found then raise exception 'VANTAGE_NOT_FOUND'; end if;
  select * into c from private.vantage_credit_document_corrections where id=p_correction_id;
  if c.status=p_decision then return jsonb_build_object('id',c.id,'replayed',true); end if;
  if r.status not in ('REQUESTED','IN_STUDY') or r.created_at < now()-interval '1 year'
      or exists(select 1 from private.vantage_credit_document_corrections where request_id=r.id and kind=c.kind and revision>c.revision)
      or (p_decision in ('ACCEPTED','REJECTED') and c.status<>'SUBMITTED')
      or (p_decision='WITHDRAWN' and c.status not in ('OPEN','SUBMITTED','REJECTED')) then raise exception 'VANTAGE_CORRECTION_CONFLICT'; end if;
  if p_decision='ACCEPTED' then
    select * into d from public.vantage_credit_documents where request_id=r.id and kind=c.kind and revision=c.revision and user_id=r.user_id;
    if not found or not exists(select 1 from storage.objects where bucket_id='vantage-credit-documents' and name=d.storage_path) then
      raise exception 'VANTAGE_CORRECTION_FILE_MISSING';
    end if;
  end if;
  update private.vantage_credit_document_corrections set status=p_decision,decided_at=now() where id=c.id;
  insert into public.admin_audit_log(admin_id,action,target_table,target_id,details)
    values(p_actor_user_id,'vantage_correction_review','vantage_credit_document_corrections',c.id,jsonb_build_object('from',c.status,'to',p_decision));
  return jsonb_build_object('id',c.id,'replayed',false);
end $$;

-- Bounded owner/admin read model. No paths, digests, contact details or admin IDs.
create function public.vantage_credit_corrections_snapshot_server(p_requester_user_id uuid,p_request_ids uuid[],p_admin boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_corrections jsonb; v_docs jsonb;
begin
  if p_requester_user_id is null or p_admin is null or p_request_ids is null or cardinality(p_request_ids)>20 or array_position(p_request_ids,null) is not null then raise exception 'VANTAGE_CORRECTION_INVALID'; end if;
  if p_admin then perform public._pisao_assert_super_admin(p_requester_user_id); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'requestId',c.request_id,'kind',c.kind,'revision',c.revision,
    'reason',c.reason,'status',c.status,'requestedAt',c.requested_at,'dueAt',c.due_at,'submittedAt',c.submitted_at,'decidedAt',c.decided_at,
    'documentId',case when p_admin and c.submitted_at is not null then d.id else null end)
    order by c.requested_at,c.id),'[]'::jsonb) into v_corrections
  from private.vantage_credit_document_corrections c join public.vantage_credit_requests r on r.id=c.request_id
    left join public.vantage_credit_documents d on d.request_id=c.request_id and d.kind=c.kind and d.revision=c.revision
  where r.id=any(p_request_ids) and (p_admin or r.user_id=p_requester_user_id);
  if p_admin then
    select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'request_id',d.request_id,'kind',d.kind,'revision',d.revision)),'[]'::jsonb) into v_docs
      from public.vantage_credit_requests r cross join lateral private.vantage_credit_effective_documents(r.id) d where r.id=any(p_request_ids);
  end if;
  return jsonb_build_object('corrections',v_corrections,'documents',v_docs);
end $$;

revoke all on function public.vantage_credit_open_correction_server(uuid,uuid,uuid,text,text),
 public.vantage_credit_reserve_correction_server(uuid,uuid,text,text,integer),
 public.vantage_credit_submit_correction_server(uuid,uuid,text),
 public.vantage_credit_review_correction_server(uuid,uuid,text),
 public.vantage_credit_corrections_snapshot_server(uuid,uuid[],boolean) from public,anon,authenticated,service_role;
grant execute on function public.vantage_credit_open_correction_server(uuid,uuid,uuid,text,text),
 public.vantage_credit_reserve_correction_server(uuid,uuid,text,text,integer),
 public.vantage_credit_submit_correction_server(uuid,uuid,text),
 public.vantage_credit_review_correction_server(uuid,uuid,text),
 public.vantage_credit_corrections_snapshot_server(uuid,uuid[],boolean) to service_role;

-- Preparation fingerprints the accepted versions only; unmodified cases keep the same fingerprint.
create or replace function private.vantage_credit_preflight_state(p_request_id uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  r public.vantage_credit_requests;
  prep private.vantage_credit_integration_preparations;
  v_version integer;
  v_filed boolean;
  v_kyc boolean;
  v_consent boolean;
  v_docs integer;
  v_present integer;
  v_manifest jsonb;
  v_fingerprint text;
  v_state text;
begin
  select * into r from public.vantage_credit_requests where id = p_request_id;
  if not found then return null; end if;
  select coalesce(max(e.sequence),0) into v_version
    from public.vantage_credit_provider_events e where e.request_id = r.id;
  select exists(select 1 from public.vantage_credit_provider_events e
    where e.request_id = r.id and e.event_type = 'FILED'
      and not exists(select 1 from public.vantage_credit_provider_events c
        where c.request_id = e.request_id and c.voids_sequence = e.sequence)) into v_filed;
  select exists(select 1 from public.profiles p where p.id = r.user_id and p.kyc_status = 'verified') into v_kyc;
  -- Verify the stored study consent, never interpret it as consent to automated transfer.
  v_consent := r.consent_version = 'VANTAGE-CONSENT-v2'
    and exists(select 1 from public.vantage_credit_settings s where s.id and s.consent_version = r.consent_version)
    and r.consent_sha256 = encode(sha256(convert_to(r.consent_snapshot,'UTF8')),'hex');
  select count(*)::integer, count(*) filter (where exists(
      select 1 from storage.objects o where o.bucket_id = 'vantage-credit-documents' and o.name = d.storage_path
    ))::integer,
    jsonb_agg(jsonb_build_object('kind',d.kind,'id',d.id,'sha256',d.sha256,'size',d.size_bytes,'mime',d.mime) order by d.kind)
    into v_docs,v_present,v_manifest
    from private.vantage_credit_effective_documents(r.id) d where d.user_id = r.user_id;

  select * into prep from private.vantage_credit_integration_preparations
    where request_id = r.id and provider_version = v_version;

  if r.created_at < now() - interval '1 year' then v_state := 'EXPIRED';
  elsif r.status <> 'APPROVED' then v_state := 'NOT_APPROVED';
  elsif v_filed then v_state := 'ALREADY_FILED';
  elsif not v_kyc or not v_consent or v_docs <> 5 or v_present <> 5 or v_version >= 30 then v_state := 'BLOCKED';
  else
    -- Canonical internal metadata only; UUID, consent digest, immutable document metadata,
    -- and provider history version. No personal fields or storage paths exported.
    v_fingerprint := encode(sha256(convert_to(jsonb_build_object(
      'contract','ctg-vantage-preflight-v1','requestId',r.id,'consentSha256',r.consent_sha256,
      'providerVersion',v_version,'documents',v_manifest
    )::text,'UTF8')),'hex');
    if prep.id is null then v_state := 'READY';
    elsif prep.manifest_sha256 = v_fingerprint then v_state := 'PREPARED';
    else v_state := 'BLOCKED'; v_fingerprint := null;
    end if;
  end if;
  return jsonb_build_object(
    'requestId',r.id,'state',v_state,'providerVersion',v_version,
    'kycVerified',v_kyc,'studyConsentVerified',v_consent,'documentCount',v_docs,
    'storageObjectCount',v_present,'fingerprint',v_fingerprint,
    'preparedAt',case when v_state = 'PREPARED' then prep.prepared_at else null end
  );
end $$;
revoke all on function private.vantage_credit_preflight_state(uuid) from public, anon, authenticated, service_role;
