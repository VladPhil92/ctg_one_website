-- Disposable CI database only. Fake identities, metadata and no uploaded or transmitted files.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if current_setting('ctg.financial_test_target',true) is distinct from 'local-ephemeral-supabase' then
    raise exception 'FINANCIAL_TEST_TARGET_REQUIRED';
  end if;
end $$;
create function pg_temp.expect(got boolean, what text) returns void language plpgsql as $$
begin if got is not true then raise exception 'FAILED %',what; end if; end $$;
create function pg_temp.attempt(command text) returns text language plpgsql as $$
begin execute command; return 'ok'; exception when others then return sqlerrm; end $$;
insert into auth.users(id,email) values
  ('4d000000-0000-0000-0000-000000000001','readiness-admin@example.test'),
  ('4d000000-0000-0000-0000-000000000002','readiness-user@example.test');
insert into public.profiles(id,email) select id,email from auth.users where email in ('readiness-admin@example.test','readiness-user@example.test') on conflict do nothing;
update public.profiles set role='admin' where id='4d000000-0000-0000-0000-000000000001';
insert into private.ctg_superadmin_owner(singleton,user_id) values (true,'4d000000-0000-0000-0000-000000000001');
insert into public.investment_participant_profiles(user_id,investment_role) values ('4d000000-0000-0000-0000-000000000001','SUPER_ADMIN')
  on conflict (user_id) do update set investment_role='SUPER_ADMIN';
insert into private.verified_identity_people(fingerprint,user_id)
  values (repeat('c',64),'4d000000-0000-0000-0000-000000000002');
update public.profiles set kyc_status='verified' where id='4d000000-0000-0000-0000-000000000002';
select set_config('request.jwt.claim.role','service_role',true);

do $$
declare
  actor uuid := '4d000000-0000-0000-0000-000000000001';
  applicant uuid := '4d000000-0000-0000-0000-000000000002';
  r uuid; state jsonb; fingerprint text; original text; k uuid; decision_id uuid; kind text; path text;
  intake_before boolean;
  consent text := repeat('synthetic consent for the study only. ',3);
  day date := (now() at time zone 'America/Bogota')::date;
  checks jsonb := '{"realPilotEvidence":true,"authorizedChannelAndConsent":true,"operationalOwnership":true,"contingencyReviewed":true}';
  fn text := 'public.vantage_credit_record_pilot_acceptance_server(uuid,text,uuid,text,jsonb,uuid,boolean)';
  read_fn text := 'public.vantage_credit_pilot_readiness_server(uuid)';
begin
  select enabled into intake_before from public.vantage_credit_settings where id=true;
  perform pg_temp.expect(not has_function_privilege('authenticated',fn,'EXECUTE') and not has_function_privilege('anon',fn,'EXECUTE')
    and has_function_privilege('service_role',fn,'EXECUTE') and not has_function_privilege('authenticated',read_fn,'EXECUTE')
    and not has_function_privilege('anon',read_fn,'EXECUTE') and has_function_privilege('service_role',read_fn,'EXECUTE')
    and not has_function_privilege('service_role','private.vantage_pilot_readiness_evidence()','EXECUTE'),'service-only boundaries');
  state:=public.vantage_credit_pilot_readiness_server(actor);
  original:=state->>'fingerprint';
  perform pg_temp.expect((state->'counts'->>'requests')::int=0 and not (state->>'eligible')::boolean and state->'acceptance'->>'state'='NONE','empty pilot blocked');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_pilot_readiness_server(%L)',applicant))='ADMIN_ACTOR_FORBIDDEN','nonadmin read denied');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_pilot_acceptance_server(%L,%L,null,%L,%L,%L,true)',applicant,original,'ACCEPT',checks,gen_random_uuid()))='ADMIN_ACTOR_FORBIDDEN','nonadmin write denied');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_pilot_acceptance_server(%L,%L,null,%L,%L,%L,true)',actor,original,'ACCEPT',checks,gen_random_uuid()))='VANTAGE_PILOT_BLOCKED','empty pilot cannot be accepted');

  insert into public.vantage_credit_requests(user_id,full_name,profile_kind,entity,has_other_credits,portfolio_purchase_requested,
    requested_amount_cop,contact_phone,consent_version,consent_sha256,consent_snapshot,idempotency_key)
  values (applicant,'Persona Sintética','PENSIONADO','Colpensiones',false,false,1000000,'3001234567','VANTAGE-CONSENT-v2',
    encode(sha256(convert_to(consent,'UTF8')),'hex'),consent,'readiness-test-one') returning id into r;
  perform public.vantage_credit_decide_server(actor,r,'APPROVED','Resultado interno de prueba',null);
  foreach kind in array array['CEDULA_FRENTE','CEDULA_REVERSO','DESPRENDIBLE_1','DESPRENDIBLE_2','DESPRENDIBLE_3'] loop
    path := 'synthetic-readiness/'||kind;
    insert into public.vantage_credit_documents(user_id,request_id,kind,storage_path,sha256,mime,size_bytes)
      values (applicant,r,kind,path,repeat('d',64),'application/pdf',100);
    insert into storage.objects(bucket_id,name) values ('vantage-credit-documents',path);
  end loop;
  state:=public.vantage_credit_preflight_snapshot_server(actor,array[r])->0;
  fingerprint:=state->>'fingerprint';
  perform public.vantage_credit_prepare_integration_server(actor,r,0,fingerprint,true);
  perform public.vantage_credit_record_quality_server(actor,r,0,fingerprint,0,'REVIEW',
    '{"identityMatch":true,"incomeDocuments":true,"requirementsReviewed":true,"authorizedChannel":true}',true);
  perform public.vantage_credit_record_provider_event_server(actor,r,'FILED','READINESS-CASE','EVIDENCE-1',day,null,0,gen_random_uuid(),true);
  perform public.vantage_credit_record_provider_event_server(actor,r,'PROVIDER_APPROVED','READINESS-CASE','EVIDENCE-2',day,null,1,gen_random_uuid(),true);
  perform public.vantage_credit_record_provider_event_server(actor,r,'DISBURSED','READINESS-CASE','EVIDENCE-3',day,1000000,2,gen_random_uuid(),true);
  state:=public.vantage_credit_pilot_readiness_server(actor);
  perform pg_temp.expect((state->'counts'->>'filed')::int=1 and (state->'counts'->>'unreviewedFilings')::int=0
    and (state->'counts'->>'unmatchedTerminal')::int=1 and not (state->>'eligible')::boolean,'terminal review required');
  perform public.vantage_credit_record_outcome_review_server(actor,r,3,3,0,'MATCHED','PORTAL',null,gen_random_uuid(),true);
  state:=public.vantage_credit_pilot_readiness_server(actor);
  fingerprint:=state->>'fingerprint';
  perform pg_temp.expect((state->>'eligible')::boolean and (state->'counts'->>'reconciledDisbursements')::int=1,'all automatic gates pass in fixture');
  perform pg_temp.expect(state::text not like '%READINESS-CASE%' and state::text not like '%EVIDENCE-%' and state::text not like '%'||r::text||'%' and state::text not like '%3001234567%','no case data');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_pilot_acceptance_server(%L,%L,null,%L,%L,%L,true)',actor,original,'ACCEPT',checks,gen_random_uuid()))='VANTAGE_PILOT_CONFLICT','stale fingerprint denied');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_pilot_acceptance_server(%L,%L,null,%L,%L,%L,true)',actor,fingerprint,'ACCEPT',checks-'realPilotEvidence',gen_random_uuid()))='VANTAGE_PILOT_INVALID','incomplete checklist denied');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_pilot_acceptance_server(%L,%L,null,%L,%L,%L,false)',actor,fingerprint,'ACCEPT',checks,gen_random_uuid()))='VANTAGE_PILOT_INVALID','confirmation required');
  k:=gen_random_uuid();
  perform public.vantage_credit_record_pilot_acceptance_server(actor,fingerprint,null,'ACCEPT',checks,k,true);
  perform pg_temp.expect((public.vantage_credit_record_pilot_acceptance_server(actor,fingerprint,null,'ACCEPT',checks,k,true)->>'replayed')::boolean,'idempotent retry');
  state:=public.vantage_credit_pilot_readiness_server(actor);
  decision_id:=(state->'acceptance'->>'id')::uuid;
  perform pg_temp.expect(state->'acceptance'->>'state'='CURRENT' and decision_id=k,'acceptance current');
  perform pg_temp.expect((select count(*)=1 from public.admin_audit_log where target_table='vantage_pilot_readiness'),'one audit entry');
  perform pg_temp.expect((select count(*)=3 from public.vantage_credit_provider_events where request_id=r),'acceptance no provider writes');
  perform public.vantage_credit_record_provider_event_server(actor,r,'VOID_LAST','READINESS-CASE','CORRECTION-1',day,null,3,gen_random_uuid(),true);
  state:=public.vantage_credit_pilot_readiness_server(actor);
  perform pg_temp.expect(state->'acceptance'->>'state'='STALE' and not (state->>'eligible')::boolean,'changed outcome invalidates acceptance');
  perform public.vantage_credit_record_pilot_acceptance_server(actor,state->>'fingerprint',decision_id,'WITHDRAW','{}',gen_random_uuid(),true);
  state:=public.vantage_credit_pilot_readiness_server(actor);
  perform pg_temp.expect(state->'acceptance'->>'state'='WITHDRAWN' and (state->'acceptance'->>'revision')::int=2,'withdrawal works even when blocked');
  perform pg_temp.expect((select count(*)=2 from public.admin_audit_log where target_table='vantage_pilot_readiness'),'append-only history');
  perform pg_temp.expect((select enabled is not distinct from intake_before from public.vantage_credit_settings where id=true),'no automatic intake change');
end $$;
rollback;
select 'Vantage pilot readiness PostgreSQL contract: PASS' as result;
