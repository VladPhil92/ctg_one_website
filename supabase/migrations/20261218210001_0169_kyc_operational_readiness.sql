-- Aggregate operational indicators only. No document numbers, hashes or identities.
create function public.kyc_operational_readiness_server(p_actor uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_identity_reviewer(p_actor);
  return jsonb_build_object(
    'verified_profiles', (select count(*) from public.profiles where kyc_status='verified'),
    'unbound_verified', (select count(*) from public.profiles p where p.kyc_status='verified'
      and not exists (select 1 from private.verified_identity_people i where i.user_id=p.id)),
    'missing_document_binding', (select count(*) from public.profiles p where p.kyc_status='verified'
      and exists (select 1 from private.verified_identity_people i where i.user_id=p.id)
      and not exists (select 1 from private.verified_identity_documents d where d.user_id=p.id)),
    'pending_submissions', (select count(*) from public.kyc_submissions where status='pending' and intake_state='submitted'),
    'open_recovery', (select count(*) from private.identity_recovery_requests where status in ('open','in_review')),
    'risk_events_7d', (select count(*) from private.identity_risk_events where created_at > now()-interval '7 days'),
    'key_available', exists(select 1 from vault.decrypted_secrets
      where name='ctg_kyc_document_hmac_v1' and decrypted_secret is not null),
    'observed_at', now()
  );
end;
$$;
revoke all on function public.kyc_operational_readiness_server(uuid) from public,anon,authenticated;
grant execute on function public.kyc_operational_readiness_server(uuid) to service_role;

-- Direct Storage requests must enforce the same reviewer boundary as the UI.
-- Owners retain access to their own documents.
drop policy if exists kyc_documents_storage_select on storage.objects;
create policy kyc_documents_storage_select on storage.objects
  for select to authenticated using (
    bucket_id='kyc-documents' and (
      (select auth.uid())::text = (storage.foldername(name))[1]
      or ((select auth.jwt()->>'aal')='aal2' and (select public.is_admin())
        and (select public.get_investment_role()) in ('SUPER_ADMIN','FINANCE_ADMIN','AUDITOR'))
    )
  );
