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
  ('4d000000-0000-0000-0000-000000000001','correction-admin@example.test'),
  ('4d000000-0000-0000-0000-000000000002','correction-user@example.test');
insert into public.profiles(id,email) select id,email from auth.users where email in ('correction-admin@example.test','correction-user@example.test') on conflict do nothing;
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
 r uuid; old_r uuid; c uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); doc_kind text; path text;
 reservation jsonb; snapshot jsonb; original uuid; consent text := repeat('synthetic consent for the study only. ',3);
begin
 perform pg_temp.expect(not has_table_privilege('service_role','private.vantage_credit_document_corrections','SELECT,INSERT,UPDATE,DELETE')
  and not has_table_privilege('authenticated','private.vantage_credit_document_corrections','SELECT'),'private corrections');
 perform pg_temp.expect(not has_function_privilege('authenticated','public.vantage_credit_reserve_correction_server(uuid,uuid,text,text,integer)','EXECUTE')
  and not has_function_privilege('anon','public.vantage_credit_corrections_snapshot_server(uuid,uuid[],boolean)','EXECUTE')
  and has_function_privilege('service_role','public.vantage_credit_reserve_correction_server(uuid,uuid,text,text,integer)','EXECUTE'),'service only');
 insert into public.vantage_credit_requests(user_id,full_name,profile_kind,entity,has_other_credits,portfolio_purchase_requested,
 requested_amount_cop,contact_phone,consent_version,consent_sha256,consent_snapshot,idempotency_key)
 values(applicant,'Persona Sintética','PENSIONADO','Colpensiones',false,false,1000000,'3001234567','VANTAGE-CONSENT-v2',
 encode(sha256(convert_to(consent,'UTF8')),'hex'),consent,'correction-test-one') returning id into r;
 foreach doc_kind in array array['CEDULA_FRENTE','CEDULA_REVERSO','DESPRENDIBLE_1','DESPRENDIBLE_2','DESPRENDIBLE_3'] loop
  path:='synthetic-correction/'||doc_kind;
  insert into public.vantage_credit_documents(user_id,request_id,kind,storage_path,sha256,mime,size_bytes)
   values(applicant,r,doc_kind,path,repeat('d',64),'application/pdf',100);
  insert into storage.objects(bucket_id,name) values('vantage-credit-documents',path);
 end loop;
 select id into original from public.vantage_credit_documents where request_id=r and kind='CEDULA_FRENTE';
 perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_open_correction_server(%L,%L,%L,%L,%L)',applicant,r,c,'CEDULA_FRENTE','ILLEGIBLE'))='ADMIN_ACTOR_FORBIDDEN','admin guard');
 perform public.vantage_credit_open_correction_server(actor,r,c,'CEDULA_FRENTE','ILLEGIBLE');
 perform pg_temp.expect((public.vantage_credit_open_correction_server(actor,r,c,'CEDULA_FRENTE','ILLEGIBLE')->>'replayed')::boolean,'open idempotent');
 perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_decide_server(%L,%L,%L,%L,null)',actor,r,'APPROVED','Internal synthetic note'))='VANTAGE_CORRECTION_PENDING','approval blocked');
 perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_reserve_correction_server(%L,%L,%L,%L,100)',actor,c,repeat('e',64),'application/pdf'))='VANTAGE_NOT_FOUND','other owner denied');
 update public.profiles set kyc_status='pending' where id=applicant;
 perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_reserve_correction_server(%L,%L,%L,%L,100)',applicant,c,repeat('e',64),'application/pdf'))='VANTAGE_KYC_REQUIRED','KYC revoked');
 update public.profiles set kyc_status='verified' where id=applicant;
 reservation:=public.vantage_credit_reserve_correction_server(applicant,c,repeat('e',64),'application/pdf',100);
 path:=reservation->>'path';
 perform pg_temp.expect(reservation=public.vantage_credit_reserve_correction_server(applicant,c,repeat('e',64),'application/pdf',100),'same bytes retry');
 perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_reserve_correction_server(%L,%L,%L,%L,100)',applicant,c,repeat('f',64),'application/pdf'))='VANTAGE_CORRECTION_FILE_LOCKED','immutable reservation');
 perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_submit_correction_server(%L,%L,%L)',applicant,c,repeat('e',64)))='VANTAGE_CORRECTION_FILE_MISSING','missing storage');
 insert into storage.objects(bucket_id,name) values('vantage-credit-documents',path);
 perform public.vantage_credit_submit_correction_server(applicant,c,repeat('e',64));
 perform pg_temp.expect((public.vantage_credit_submit_correction_server(applicant,c,repeat('e',64))->>'replayed')::boolean,'submit replay');
 perform pg_temp.expect((select id=original from private.vantage_credit_effective_documents(r) where kind='CEDULA_FRENTE'),'pending preserves original');
 snapshot:=public.vantage_credit_corrections_snapshot_server(applicant,array[r],false);
 perform pg_temp.expect(snapshot->'corrections'->0->>'status'='SUBMITTED' and snapshot->'corrections'->0->>'documentId' is null
   and snapshot::text not like '%synthetic-correction%' and snapshot::text not like '%'||path||'%','owner private read');
 perform pg_temp.expect(jsonb_array_length(public.vantage_credit_corrections_snapshot_server(actor,array[r],false)->'corrections')=0,'other owner no read');
 perform public.vantage_credit_review_correction_server(actor,c,'REJECTED');
 perform pg_temp.expect(private.vantage_credit_has_unresolved_corrections(r),'rejected blocks');
 perform public.vantage_credit_open_correction_server(actor,r,c2,'CEDULA_FRENTE','INCOMPLETE');
 reservation:=public.vantage_credit_reserve_correction_server(applicant,c2,repeat('f',64),'application/pdf',100);
 insert into storage.objects(bucket_id,name) values('vantage-credit-documents',reservation->>'path');
 perform public.vantage_credit_submit_correction_server(applicant,c2,repeat('f',64));
 perform public.vantage_credit_review_correction_server(actor,c2,'ACCEPTED');
 perform pg_temp.expect(not private.vantage_credit_has_unresolved_corrections(r),'accepted resolves latest');
 perform pg_temp.expect((select revision=2 from private.vantage_credit_effective_documents(r) where kind='CEDULA_FRENTE'),'effective revision two');
 perform pg_temp.expect((select count(*)=7 from public.vantage_credit_documents where request_id=r),'original and all revisions retained');
 perform pg_temp.expect((select count(*)=6 from public.vantage_credit_email_outbox where request_id=r and event_type like 'CORRECTION_%'),'one notice per transition');
 perform public.vantage_credit_decide_server(actor,r,'APPROVED','Internal synthetic note',null);
 snapshot:=public.vantage_credit_preflight_snapshot_server(actor,array[r])->0;
 perform pg_temp.expect(snapshot->>'state'='READY' and (snapshot->>'documentCount')::int=5 and (snapshot->>'storageObjectCount')::int=5,'effective preflight exact five');
 perform pg_temp.expect(not exists(select 1 from public.vantage_credit_provider_events where request_id=r),'nothing transmitted externally');
 perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_open_correction_server(%L,%L,%L,%L,%L)',actor,r,gen_random_uuid(),'CEDULA_REVERSO','ILLEGIBLE'))='VANTAGE_CORRECTION_CONFLICT','approved frozen');
 insert into public.vantage_credit_requests(user_id,full_name,profile_kind,entity,has_other_credits,portfolio_purchase_requested,
 requested_amount_cop,contact_phone,consent_version,consent_sha256,consent_snapshot,idempotency_key,created_at,status,decided_by,decided_at,decision_note)
 values(applicant,'Persona Sintética','PENSIONADO','Colpensiones',false,false,1000000,'3001234567','VANTAGE-CONSENT-v2',repeat('a',64),consent,
 'correction-expired',now()-interval '1 year 1 day','APPROVED',actor,now()-interval '1 year 1 day','Historical synthetic note') returning id into old_r;
 insert into private.vantage_credit_document_corrections(id,request_id,kind,revision,reason) values(gen_random_uuid(),old_r,'CEDULA_FRENTE',1,'ILLEGIBLE');
 perform public.vantage_credit_purge_expired_server('{}');
 perform pg_temp.expect(not exists(select 1 from private.vantage_credit_document_corrections where request_id=old_r),'retention cascades');
end $$;
rollback;
select 'Vantage document corrections PostgreSQL contract: PASS' as result;
