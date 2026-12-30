-- 0211: internal preparation of Vantage case handoffs. No requests are sent,
-- no provider credentials/endpoint/webhook, and no authorization to transmit.
-- Only a fingerprint of the verified local metadata is persisted, not a payload.
create table private.vantage_credit_integration_preparations (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.vantage_credit_requests(id) on delete cascade,
  provider_version integer not null check (provider_version between 0 and 29),
  manifest_sha256 text not null check (manifest_sha256 ~ '^[0-9a-f]{64}$'),
  prepared_at timestamptz not null default now(),
  unique (request_id, provider_version)
);
alter table private.vantage_credit_integration_preparations enable row level security;
revoke all on table private.vantage_credit_integration_preparations from public, anon, authenticated, service_role;
comment on table private.vantage_credit_integration_preparations is
  'Internal, non-dispatchable preparation evidence. No payload, no external send. Retention cascades with the parent request.';

-- Internal read model used both for the operator checklist and the atomic write.
-- Version includes corrections; an old preparation never authorizes a new version.
create function private.vantage_credit_preflight_state(p_request_id uuid)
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
    from public.vantage_credit_documents d where d.request_id = r.id and d.user_id = r.user_id;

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

create function public.vantage_credit_preflight_snapshot_server(p_actor_user_id uuid, p_request_ids uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_result jsonb;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_request_ids is null or cardinality(p_request_ids) > 20 or array_position(p_request_ids,null) is not null
    then raise exception 'VANTAGE_PREFLIGHT_INVALID'; end if;
  select coalesce(jsonb_agg(s.info) filter (where s.info is not null),'[]'::jsonb) into v_result
    from (select private.vantage_credit_preflight_state(i.id) as info from (select distinct unnest(p_request_ids) as id) i) s;
  return v_result;
end $$;
revoke all on function public.vantage_credit_preflight_snapshot_server(uuid,uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.vantage_credit_preflight_snapshot_server(uuid,uuid[]) to service_role;

create function public.vantage_credit_prepare_integration_server(
  p_actor_user_id uuid, p_request_id uuid, p_expected_version integer, p_expected_fingerprint text, p_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_state jsonb;
  v_id uuid;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_confirmed is not true or p_request_id is null or p_expected_version is null or p_expected_version not between 0 and 29
    or p_expected_fingerprint is null or p_expected_fingerprint !~ '^[0-9a-f]{64}$'
    then raise exception 'VANTAGE_PREFLIGHT_INVALID'; end if;
  -- Same parent lock as manual external events. Never prepare an already-filed or stale case.
  perform 1 from public.vantage_credit_requests where id = p_request_id for update;
  if not found then raise exception 'VANTAGE_NOT_FOUND'; end if;
  v_state := private.vantage_credit_preflight_state(p_request_id);
  if v_state->>'state' not in ('READY','PREPARED')
    or (v_state->>'providerVersion')::integer <> p_expected_version
    or v_state->>'fingerprint' is distinct from p_expected_fingerprint
    then raise exception 'VANTAGE_PREFLIGHT_CONFLICT'; end if;
  if v_state->>'state' = 'PREPARED' then
    return jsonb_build_object('replayed',true,'preflight',v_state);
  end if;
  insert into private.vantage_credit_integration_preparations(request_id,provider_version,manifest_sha256)
    values (p_request_id,p_expected_version,p_expected_fingerprint) returning id into v_id;
  -- Audit contains only the random preparation id and action, not case data or document hashes.
  insert into public.admin_audit_log(admin_id,action,target_table,target_id,details)
    values (p_actor_user_id,'vantage_integration_prepared','vantage_credit_integration_preparations',v_id,
      jsonb_build_object('mode','INTERNAL_ONLY'));
  return jsonb_build_object('replayed',false,'preflight',private.vantage_credit_preflight_state(p_request_id));
end $$;
revoke all on function public.vantage_credit_prepare_integration_server(uuid,uuid,integer,text,boolean) from public, anon, authenticated, service_role;
grant execute on function public.vantage_credit_prepare_integration_server(uuid,uuid,integer,text,boolean) to service_role;
