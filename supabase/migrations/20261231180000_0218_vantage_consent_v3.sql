-- 0218: consentimiento Vantage v3 (declara no tener embargos ni procesos activos de insolvencia).
-- Las solicitudes ya enviadas con v2 siguen siendo válidas; no cambia el estado de la función (enabled).
update public.vantage_credit_settings set consent_version = 'VANTAGE-CONSENT-v3', updated_at = now() where id;
alter table public.vantage_credit_settings alter column consent_version set default 'VANTAGE-CONSENT-v3';

-- El preflight acepta el consentimiento v2 (solicitudes previas) y v3, siempre con su hash íntegro.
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
  v_consent := r.consent_version in ('VANTAGE-CONSENT-v2','VANTAGE-CONSENT-v3')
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
