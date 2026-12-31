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
  ('4c000000-0000-0000-0000-000000000001','preflight-admin@example.test'),
  ('4c000000-0000-0000-0000-000000000002','preflight-user@example.test');
insert into public.profiles(id,email) select id,email from auth.users where email in ('preflight-admin@example.test','preflight-user@example.test') on conflict do nothing;
update public.profiles set role='admin' where id='4c000000-0000-0000-0000-000000000001';
insert into private.ctg_superadmin_owner(singleton,user_id) values (true,'4c000000-0000-0000-0000-000000000001');
insert into public.investment_participant_profiles(user_id,investment_role) values ('4c000000-0000-0000-0000-000000000001','SUPER_ADMIN')
  on conflict (user_id) do update set investment_role='SUPER_ADMIN';
insert into private.verified_identity_people(fingerprint,user_id)
  values (repeat('c',64),'4c000000-0000-0000-0000-000000000002');
update public.profiles set kyc_status='verified' where id='4c000000-0000-0000-0000-000000000002';
select set_config('request.jwt.claim.role','service_role',true);

do $$
declare
  actor uuid := '4c000000-0000-0000-0000-000000000001';
  applicant uuid := '4c000000-0000-0000-0000-000000000002';
  r uuid; old_r uuid; bad_r uuid; kind text; path text; state jsonb; result jsonb; fingerprint text; second_fp text;
  consent text := repeat('synthetic consent for the study only. ',3);
  day date := (now() at time zone 'America/Bogota')::date;
  quality_checks jsonb := '{"identityMatch":true,"incomeDocuments":true,"requirementsReviewed":true,"authorizedChannel":true}'::jsonb;
  quality_fn text := 'public.vantage_credit_record_quality_server(uuid,uuid,integer,text,integer,text,jsonb,boolean)';
  prep_fn text := 'public.vantage_credit_prepare_integration_server(uuid,uuid,integer,text,boolean)';
  read_fn text := 'public.vantage_credit_preflight_snapshot_server(uuid,uuid[])';
begin
  perform pg_temp.expect(not has_table_privilege('service_role','private.vantage_credit_integration_preparations','SELECT,INSERT,UPDATE,DELETE') and
    not has_table_privilege('authenticated','private.vantage_credit_integration_preparations','SELECT,INSERT,UPDATE,DELETE'),'no table access');
  perform pg_temp.expect(not has_function_privilege('authenticated',prep_fn,'EXECUTE') and not has_function_privilege('anon',prep_fn,'EXECUTE')
    and has_function_privilege('service_role',prep_fn,'EXECUTE') and not has_function_privilege('authenticated',read_fn,'EXECUTE')
    and not has_function_privilege('anon',read_fn,'EXECUTE') and has_function_privilege('service_role',read_fn,'EXECUTE'),'RPC service only');
  perform pg_temp.expect(not has_function_privilege('service_role','private.vantage_credit_preflight_state(uuid)','EXECUTE'),'helper inaccessible');

  insert into public.vantage_credit_requests(user_id,full_name,profile_kind,entity,has_other_credits,portfolio_purchase_requested,
    requested_amount_cop,contact_phone,consent_version,consent_sha256,consent_snapshot,idempotency_key)
  values (applicant,'Persona Sintética','PENSIONADO','Colpensiones',false,false,1000000,'3001234567','VANTAGE-CONSENT-v2',
    encode(sha256(convert_to(consent,'UTF8')),'hex'),consent,'preflight-test-one') returning id into r;
  state := public.vantage_credit_preflight_snapshot_server(actor,array[r])->0;
  perform pg_temp.expect(state->>'state'='NOT_APPROVED','not approved');
  perform public.vantage_credit_decide_server(actor,r,'APPROVED','Resultado interno de prueba',null);
  foreach kind in array array['CEDULA_FRENTE','CEDULA_REVERSO','DESPRENDIBLE_1','DESPRENDIBLE_2','DESPRENDIBLE_3'] loop
    path := 'synthetic-preflight/'||kind;
    insert into public.vantage_credit_documents(user_id,request_id,kind,storage_path,sha256,mime,size_bytes)
      values (applicant,r,kind,path,repeat('d',64),'application/pdf',100);
    if kind <> 'DESPRENDIBLE_3' then insert into storage.objects(bucket_id,name) values ('vantage-credit-documents',path); end if;
  end loop;
  state := public.vantage_credit_preflight_snapshot_server(actor,array[r])->0;
  perform pg_temp.expect(state->>'state'='BLOCKED' and (state->>'storageObjectCount')::int=4,'missing object blocks preparation');
  insert into storage.objects(bucket_id,name) values ('vantage-credit-documents','synthetic-preflight/DESPRENDIBLE_3');
  state := public.vantage_credit_preflight_snapshot_server(actor,array[r])->0;
  fingerprint := state->>'fingerprint';
  perform pg_temp.expect(state->>'state'='READY' and length(fingerprint)=64
    and (state->>'studyConsentVerified')::boolean and (state->>'documentCount')::int=5,'ready and verified');
  perform pg_temp.expect(state::text not like '%synthetic-preflight%' and state::text not like '%3001234567%'
    and state::text not like '%Persona Sintética%' and state::text not like '%synthetic consent%','no personal or file data in preflight');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_preflight_snapshot_server(%L,array[%L]::uuid[])',applicant,r))='ADMIN_ACTOR_FORBIDDEN','nonadmin read blocked');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_prepare_integration_server(%L,%L,0,%L,true)',applicant,r,fingerprint))='ADMIN_ACTOR_FORBIDDEN','nonadmin write blocked');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_prepare_integration_server(%L,%L,0,%L,false)',actor,r,fingerprint))='VANTAGE_PREFLIGHT_INVALID','explicit confirmation');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_prepare_integration_server(%L,%L,0,%L,true)',actor,r,repeat('f',64)))='VANTAGE_PREFLIGHT_CONFLICT','stale fingerprint blocked');
  update public.profiles set kyc_status='pending' where id=applicant;
  perform pg_temp.expect((public.vantage_credit_preflight_snapshot_server(actor,array[r])->0->>'state')='BLOCKED','KYC rechecked');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_prepare_integration_server(%L,%L,0,%L,true)',actor,r,fingerprint))='VANTAGE_PREFLIGHT_CONFLICT','revoked KYC blocks write');
  update public.profiles set kyc_status='verified' where id=applicant;
  perform pg_temp.expect(not has_function_privilege('authenticated',quality_fn,'EXECUTE')
    and not has_function_privilege('anon',quality_fn,'EXECUTE') and has_function_privilege('service_role',quality_fn,'EXECUTE')
    and not has_function_privilege('service_role','private.vantage_quality_state(uuid,jsonb)','EXECUTE'),'quality access restricted');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_quality_server(%L,%L,0,%L,0,%L,%L,true)',
    actor,r,fingerprint,'REVIEW',quality_checks))='VANTAGE_QUALITY_CONFLICT','quality requires preparation');
  result := public.vantage_credit_prepare_integration_server(actor,r,0,fingerprint,true);
  perform pg_temp.expect(result->'preflight'->>'state'='PREPARED' and (result->>'replayed')::boolean=false,'prepare stored');
  perform pg_temp.expect((public.vantage_credit_prepare_integration_server(actor,r,0,fingerprint,true)->>'replayed')::boolean,'idempotent replay');
  perform pg_temp.expect((select count(*)=1 from private.vantage_credit_integration_preparations where request_id=r),'only one preparation');
  perform pg_temp.expect((select count(*)=1 from public.admin_audit_log where action='vantage_integration_prepared' and target_id in
    (select id from private.vantage_credit_integration_preparations where request_id=r)),'one audit entry');
  perform pg_temp.expect(not exists(select 1 from public.vantage_credit_provider_events where request_id=r)
    and not exists(select 1 from public.vantage_credit_email_outbox where request_id=r and event_type like 'PROVIDER_UPDATE_%'),'preparation does not file or notify');
  state:=public.vantage_credit_preflight_snapshot_server(actor,array[r])->0;
  perform pg_temp.expect(state->>'qualityState'='PENDING' and (state->>'qualityRevision')::int=0,'legacy/prepared rows unreviewed');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_quality_server(%L,%L,0,%L,0,%L,%L,true)',
    applicant,r,fingerprint,'REVIEW',quality_checks))='ADMIN_ACTOR_FORBIDDEN','nonadmin quality write blocked');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_quality_server(%L,%L,0,%L,0,%L,%L,true)',
    actor,r,fingerprint,'REVIEW',quality_checks-'authorizedChannel'))='VANTAGE_QUALITY_INVALID','all four attestations required');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_quality_server(%L,%L,0,%L,0,%L,%L,false)',
    actor,r,fingerprint,'REVIEW',quality_checks))='VANTAGE_QUALITY_INVALID','explicit confirmation required');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_quality_server(%L,%L,0,%L,0,%L,%L,true)',
    actor,r,repeat('f',64),'REVIEW',quality_checks))='VANTAGE_QUALITY_CONFLICT','stale fingerprint rejected');
  result:=public.vantage_credit_record_quality_server(actor,r,0,fingerprint,0,'REVIEW',quality_checks,true);
  perform pg_temp.expect(result->'quality'->>'qualityState'='REVIEWED' and (result->>'replayed')::boolean=false,'quality saved');
  perform pg_temp.expect((public.vantage_credit_record_quality_server(actor,r,0,fingerprint,0,'REVIEW',quality_checks,true)->>'replayed')::boolean,'quality replay');
  result:=public.vantage_credit_record_quality_server(actor,r,0,fingerprint,1,'WITHDRAW','{}',true);
  perform pg_temp.expect(result->'quality'->>'qualityState'='WITHDRAWN' and (result->'quality'->>'qualityRevision')::int=2,'withdrawn locally');
  perform pg_temp.expect((public.vantage_credit_record_quality_server(actor,r,0,fingerprint,1,'WITHDRAW','{}',true)->>'replayed')::boolean,'withdraw replay');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_quality_server(%L,%L,0,%L,0,%L,%L,true)',
    actor,r,fingerprint,'REVIEW',quality_checks))='VANTAGE_QUALITY_CONFLICT','old revision rejected');
  perform public.vantage_credit_record_quality_server(actor,r,0,fingerprint,2,'REVIEW',quality_checks,true);
  update public.profiles set kyc_status='pending' where id=applicant;
  perform pg_temp.expect((public.vantage_credit_preflight_snapshot_server(actor,array[r])->0->>'qualityState')='UNAVAILABLE','blocked preflight hides quality');
  update public.profiles set kyc_status='verified' where id=applicant;
  perform pg_temp.expect((select count(*)=3 from public.admin_audit_log where action in('vantage_pilot_quality_reviewed','vantage_pilot_quality_withdrawn')
    and target_id in(select id from private.vantage_credit_integration_preparations where request_id=r)),'three distinct audited transitions');
  perform pg_temp.expect(not exists(select 1 from public.vantage_credit_provider_events where request_id=r)
    and not exists(select 1 from public.vantage_credit_email_outbox where request_id=r and event_type like 'PROVIDER_UPDATE_%'),'quality does not file or notify');
  perform public.vantage_credit_record_provider_event_server(actor,r,'FILED','PREFLIGHT-CASE','EVIDENCE-1',day,null,0,gen_random_uuid(),true);
  perform pg_temp.expect((public.vantage_credit_preflight_snapshot_server(actor,array[r])->0->>'state')='ALREADY_FILED','manual filing reconciled');
  perform pg_temp.expect((public.vantage_credit_preflight_snapshot_server(actor,array[r])->0->>'qualityState')='FILED_REVIEWED','prior review linked to effective filing');
  perform pg_temp.expect((public.vantage_credit_operations_snapshot_server(actor)->'quality'->>'filedReviewed')::int=1,'review coverage aggregate');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_quality_server(%L,%L,0,%L,3,%L,%L,true)',
    actor,r,fingerprint,'WITHDRAW','{}'))='VANTAGE_QUALITY_CONFLICT','cannot change historical review after filing');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_prepare_integration_server(%L,%L,0,%L,true)',actor,r,fingerprint))='VANTAGE_PREFLIGHT_CONFLICT','no repeat preparation after filing');
  perform public.vantage_credit_record_provider_event_server(actor,r,'VOID_LAST','PREFLIGHT-CASE','EVIDENCE-2',day,null,1,gen_random_uuid(),true);
  state := public.vantage_credit_preflight_snapshot_server(actor,array[r])->0;
  second_fp := state->>'fingerprint';
  perform pg_temp.expect(state->>'state'='READY' and (state->>'providerVersion')::int=2 and second_fp<>fingerprint,'correction invalidates preparation');
  perform pg_temp.expect((public.vantage_credit_prepare_integration_server(actor,r,2,second_fp,true)->'preflight'->>'state')='PREPARED','fresh review after correction');
  perform pg_temp.expect((select count(*)=2 from private.vantage_credit_integration_preparations where request_id=r),'both versions retained');
  perform pg_temp.expect((public.vantage_credit_preflight_snapshot_server(actor,array[r])->0->>'qualityState')='PENDING','new preparation requires fresh human review');
  perform public.vantage_credit_record_provider_event_server(actor,r,'FILED','PREFLIGHT-CASE','EVIDENCE-3',day,null,2,gen_random_uuid(),true);
  perform pg_temp.expect((public.vantage_credit_preflight_snapshot_server(actor,array[r])->0->>'qualityState')='FILED_UNREVIEWED','real filing without review remains recordable');
  perform pg_temp.expect((public.vantage_credit_operations_snapshot_server(actor)->'quality')=jsonb_build_object('filedReviewed',0,'filedUnreviewed',1),'voided filing excluded from quality coverage');

  insert into public.vantage_credit_requests(user_id,full_name,profile_kind,entity,has_other_credits,portfolio_purchase_requested,
    requested_amount_cop,contact_phone,consent_version,consent_sha256,consent_snapshot,idempotency_key,status,decided_by,decided_at,decision_note)
  values (applicant,'Persona Sintética','PENSIONADO','Colpensiones',false,false,1000000,'3001234567','VANTAGE-CONSENT-v2',repeat('a',64),consent,
    'preflight-invalid-consent','APPROVED',actor,now(),'Resultado interno de prueba') returning id into bad_r;
  perform pg_temp.expect((public.vantage_credit_preflight_snapshot_server(actor,array[bad_r])->0->>'state')='BLOCKED'
    and not (public.vantage_credit_preflight_snapshot_server(actor,array[bad_r])->0->>'studyConsentVerified')::boolean,'bad consent digest blocked');
  insert into public.vantage_credit_requests(user_id,full_name,profile_kind,entity,has_other_credits,portfolio_purchase_requested,
    requested_amount_cop,contact_phone,consent_version,consent_sha256,consent_snapshot,idempotency_key,created_at,status,decided_by,decided_at,decision_note)
  values (applicant,'Persona Sintética','PENSIONADO','Colpensiones',false,false,1000000,'3001234567','VANTAGE-CONSENT-v2',repeat('a',64),consent,
    'preflight-expired',now()-interval '1 year 1 day','APPROVED',actor,now()-interval '1 year 1 day','Resultado histórico de prueba') returning id into old_r;
  insert into private.vantage_credit_integration_preparations(request_id,provider_version,manifest_sha256) values (old_r,0,repeat('a',64));
  perform pg_temp.expect((public.vantage_credit_preflight_snapshot_server(actor,array[old_r])->0->>'state')='EXPIRED','expired not prepared');
  perform public.vantage_credit_purge_expired_server('{}');
  perform pg_temp.expect(not exists(select 1 from private.vantage_credit_integration_preparations where request_id=old_r),'retention cascades');
  perform pg_temp.expect((select count(*)=2 from private.vantage_credit_integration_preparations where request_id=r),'active preparation retained');
end $$;
rollback;
select 'Vantage integration preflight and pilot quality PostgreSQL contract: PASS' as result;
