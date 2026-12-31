-- Only the disposable financial PostgreSQL CI stack; never production.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if current_setting('ctg.financial_test_target', true) is distinct from 'local-ephemeral-supabase' then
    raise exception 'FINANCIAL_TEST_TARGET_REQUIRED';
  end if;
end $$;
create function pg_temp.expect(got boolean, what text) returns void language plpgsql as $$
begin if got is not true then raise exception 'FAILED %', what; end if; end $$;
create function pg_temp.attempt(command text) returns text language plpgsql as $$
begin execute command; return 'ok'; exception when others then return sqlerrm; end $$;
insert into auth.users(id, email) values
 ('4b000000-0000-0000-0000-000000000001','provider-admin@example.test'),
 ('4b000000-0000-0000-0000-000000000002','provider-user@example.test');
insert into public.profiles(id,email) select id,email from auth.users where email in ('provider-admin@example.test','provider-user@example.test') on conflict do nothing;
update public.profiles set role = 'admin' where id = '4b000000-0000-0000-0000-000000000001';
insert into private.ctg_superadmin_owner(singleton,user_id) values (true,'4b000000-0000-0000-0000-000000000001');
insert into public.investment_participant_profiles(user_id,investment_role) values ('4b000000-0000-0000-0000-000000000001','SUPER_ADMIN')
  on conflict (user_id) do update set investment_role = 'SUPER_ADMIN';
select set_config('request.jwt.claim.role', 'service_role', true);
do $$
declare
  actor uuid := '4b000000-0000-0000-0000-000000000001';
  applicant uuid := '4b000000-0000-0000-0000-000000000002';
  r1 uuid; r2 uuid; old_req uuid; pending_req uuid; expired_mail uuid; snapshot jsonb;
  day date := (now() at time zone 'America/Bogota')::date;
  k uuid := gen_random_uuid();
  f text := 'public.vantage_credit_record_provider_event_server(uuid,uuid,text,text,text,date,bigint,integer,uuid,boolean)';
begin
  perform pg_temp.expect(not has_table_privilege('anon','public.vantage_credit_provider_events','SELECT,INSERT,UPDATE,DELETE'), 'anon has no table privileges');
  perform pg_temp.expect(not has_table_privilege('authenticated','public.vantage_credit_provider_events','SELECT,INSERT,UPDATE,DELETE'), 'authenticated has no table privileges');
  perform pg_temp.expect(has_table_privilege('service_role','public.vantage_credit_provider_events','SELECT')
    and not has_table_privilege('service_role','public.vantage_credit_provider_events','INSERT,UPDATE,DELETE,TRUNCATE'), 'server select only');
  perform pg_temp.expect(not has_function_privilege('anon',f,'EXECUTE') and not has_function_privilege('authenticated',f,'EXECUTE')
    and has_function_privilege('service_role',f,'EXECUTE'), 'RPC service only');

  insert into public.vantage_credit_requests(user_id,full_name,profile_kind,entity,has_other_credits,portfolio_purchase_requested,
    requested_amount_cop,contact_phone,consent_version,consent_sha256,consent_snapshot,idempotency_key)
  values (applicant,'Persona de Prueba','PENSIONADO','Colpensiones',false,false,1000000,'3001234567','VANTAGE-CONSENT-v2',repeat('a',64),repeat('x',80),'provider-case-one')
  returning id into r1;
  perform public.vantage_credit_decide_server(actor,r1,'APPROVED','Resultado interno de prueba',null);
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_provider_event_server(%L,%L,%L,%L,%L,%L,null,0,%L,true)',
    applicant,r1,'FILED','CASE-01','EVID-01',day,k)) = 'ADMIN_ACTOR_FORBIDDEN','nonadmin cannot record');
  perform public.vantage_credit_record_provider_event_server(actor,r1,'FILED','CASE-01','EVID-01',day,null,0,k,true);
  perform pg_temp.expect((public.vantage_credit_record_provider_event_server(actor,r1,'FILED','case-01','EVID-01',day,null,0,k,true)->>'replayed')::boolean,'idempotent normalized reference');
  insert into public.vantage_credit_requests(user_id,full_name,profile_kind,entity,has_other_credits,portfolio_purchase_requested,
    requested_amount_cop,contact_phone,consent_version,consent_sha256,consent_snapshot,idempotency_key)
  values (applicant,'Persona de Prueba','PENSIONADO','Colpensiones',false,false,1000000,'3001234567','VANTAGE-CONSENT-v2',repeat('a',64),repeat('x',80),'provider-case-two')
  returning id into r2;
  perform public.vantage_credit_decide_server(actor,r2,'APPROVED','Resultado interno de prueba',null);
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_provider_event_server(%L,%L,%L,%L,%L,%L,null,0,%L,true)',
    actor,r2,'FILED','CASE-01','EVID-02',day,gen_random_uuid())) = 'VANTAGE_PROVIDER_CONFLICT','same reference cannot be assigned twice');
  perform public.vantage_credit_record_provider_event_server(actor,r1,'VOID_LAST','CASE-01','CORRECTION',day,null,1,gen_random_uuid(),true);
  perform public.vantage_credit_record_provider_event_server(actor,r2,'FILED','CASE-01','EVID-02',day,null,0,gen_random_uuid(),true);
  perform public.vantage_credit_record_provider_event_server(actor,r2,'PROVIDER_APPROVED','CASE-01','EVID-03',day,null,1,gen_random_uuid(),true);
  perform public.vantage_credit_record_provider_event_server(actor,r2,'DISBURSED','CASE-01','EVID-04',day,1000000,2,gen_random_uuid(),true);
  perform pg_temp.expect((select status='APPROVED' from public.vantage_credit_requests where id=r2),'internal state untouched');
  perform pg_temp.expect((select count(*)=3 from public.vantage_credit_provider_events where request_id=r2),'three recorded events');

  -- Phase 0210: each new event, including a correction, enqueues one generic applicant notice.
  perform pg_temp.expect((select count(*)=2 from public.vantage_credit_email_outbox where request_id=r1 and event_type like 'PROVIDER_UPDATE_%'), 'filing + correction, not replay');
  perform pg_temp.expect((select count(*)=3 from public.vantage_credit_email_outbox where request_id=r2 and event_type like 'PROVIDER_UPDATE_%'), 'one notice for each external update');
  perform pg_temp.expect(not exists(select 1 from public.vantage_credit_email_outbox where event_type like 'PROVIDER_UPDATE_%' and (audience<>'APPLICANT' or recipient_user_id<>applicant)), 'only applicant receives update');
  perform pg_temp.expect((select count(*)=1 from public.vantage_credit_email_outbox where request_id=r1 and event_type='PROVIDER_UPDATE_1'), 'replay does not enqueue another');
  perform pg_temp.expect(not has_function_privilege('authenticated','public.vantage_credit_operations_snapshot_server(uuid)','EXECUTE')
    and not has_function_privilege('anon','public.vantage_credit_operations_snapshot_server(uuid)','EXECUTE')
    and has_function_privilege('service_role','public.vantage_credit_operations_snapshot_server(uuid)','EXECUTE'), 'snapshot server-only');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_operations_snapshot_server(%L)',applicant))='ADMIN_ACTOR_FORBIDDEN','nonadmin cannot read snapshot');
  perform pg_temp.expect(not has_function_privilege('service_role','private.vantage_provider_enqueue_email()','EXECUTE'), 'trigger not executable from app');
  insert into public.vantage_credit_requests(user_id,full_name,profile_kind,entity,has_other_credits,portfolio_purchase_requested,
    requested_amount_cop,contact_phone,consent_version,consent_sha256,consent_snapshot,idempotency_key,created_at)
  values (applicant,'Persona de Prueba','PENSIONADO','Colpensiones',false,false,1000000,'3001234567','VANTAGE-CONSENT-v2',repeat('a',64),repeat('x',80),'provider-pending-alert',now()-interval '3 days')
  returning id into pending_req;
  -- Add enough retained approved studies to prove aggregate counts and the bounded alert list.
  insert into public.vantage_credit_requests(user_id,full_name,profile_kind,entity,has_other_credits,portfolio_purchase_requested,
    requested_amount_cop,contact_phone,consent_version,consent_sha256,consent_snapshot,idempotency_key,created_at,status,decided_by,decided_at,decision_note)
  select applicant,'Persona de Prueba','PENSIONADO','Colpensiones',false,false,1000000,'3001234567','VANTAGE-CONSENT-v2',repeat('a',64),repeat('x',80),
    'provider-priority-'||n,now()-interval '8 days','APPROVED',actor,now()-interval '7 days','Resultado interno de prueba'
  from generate_series(1,14) n;
  snapshot := public.vantage_credit_operations_snapshot_server(actor);
  perform pg_temp.expect((snapshot->>'total')::int=17 and (snapshot->>'pending')::int=16,'global retained case totals');
  perform pg_temp.expect((snapshot->>'studyApproved')::int=16 and (snapshot->>'filed')::int=1 and (snapshot->>'providerApproved')::int=1 and (snapshot->>'disbursed')::int=1,'effective funnel, voided filing excluded');
  perform pg_temp.expect((snapshot->>'disbursedCop')::bigint=1000000 and (snapshot->>'providerSample')::int=1 and (snapshot->>'averageProviderDays')::numeric=0,'amount and response time from effective events only');
  perform pg_temp.expect((snapshot->>'overdue')::int=15 and jsonb_array_length(snapshot->'alerts')=12,'exact global alerts, top twelve list');
  perform pg_temp.expect((snapshot->'stages'->>'AWAITING_FILING')::int=15 and (snapshot->'stages'->>'REQUESTED')::int=1,'pending stage counts');
  perform pg_temp.expect((snapshot->'notifications'->>'queued')::int=5,'queue indicator reflects new provider notices only');
  perform pg_temp.expect(snapshot::text not like '%CASE-01%' and snapshot::text not like '%EVID-%' and snapshot::text not like '%3001234567%','snapshot has no internal refs or personal data');

  -- An expired historical request with an event: production purge must remove both.
  insert into public.vantage_credit_requests(user_id,full_name,profile_kind,entity,has_other_credits,portfolio_purchase_requested,
    requested_amount_cop,contact_phone,consent_version,consent_sha256,consent_snapshot,idempotency_key,created_at,status,decided_by,decided_at,decision_note)
  values (applicant,'Persona de Prueba','PENSIONADO','Colpensiones',false,false,1000000,'3001234567','VANTAGE-CONSENT-v2',repeat('a',64),repeat('x',80),
    'provider-case-old',now()-interval '1 year 1 day','APPROVED',actor,now()-interval '1 year 1 day','Resultado histórico de prueba')
  returning id into old_req;
  insert into public.vantage_credit_provider_events(request_id,sequence,event_type,provider_reference,evidence_reference,occurred_on,actor_user_id,idempotency_key)
  values (old_req,1,'FILED','EXPIRED-1','OLD-EVID',day-366,actor,gen_random_uuid());
  perform pg_temp.expect(not exists(select 1 from public.vantage_credit_email_outbox where request_id=old_req and event_type like 'PROVIDER_UPDATE_%'),'expired record never enqueues');
  -- A historical notice still in the queue because storage retention is delayed must not be claimed.
  insert into public.vantage_credit_email_outbox(request_id,event_type,audience,recipient_user_id)
    values (old_req,'PROVIDER_UPDATE_1','APPLICANT',applicant) returning id into expired_mail;
  perform pg_temp.expect(not exists(select 1 from public.claim_vantage_credit_emails(100,120) where id=expired_mail),'expired notice not leased');
  snapshot := public.vantage_credit_operations_snapshot_server(actor);
  perform pg_temp.expect((snapshot->>'total')::int=17 and (snapshot->'notifications'->>'processing')::int=5,'expired requests excluded before purge and queue state updated');
  perform public.vantage_credit_purge_expired_server('{}');
  perform pg_temp.expect(not exists(select 1 from public.vantage_credit_requests where id=old_req),'expired request deleted');
  perform pg_temp.expect(not exists(select 1 from public.vantage_credit_provider_events where request_id=old_req),'external history deleted with parent');
  perform pg_temp.expect(not exists(select 1 from public.vantage_credit_email_outbox where request_id=old_req),'notices deleted with parent');
  perform pg_temp.expect(exists(select 1 from public.vantage_credit_provider_events where request_id=r2),'active history retained');
  -- Phase 0216: manual reconciliation only, append-only and versioned.
  perform pg_temp.expect(not has_table_privilege('anon','private.vantage_credit_outcome_reviews','SELECT,INSERT,UPDATE,DELETE')
    and not has_table_privilege('authenticated','private.vantage_credit_outcome_reviews','SELECT,INSERT,UPDATE,DELETE')
    and not has_table_privilege('service_role','private.vantage_credit_outcome_reviews','SELECT,INSERT,UPDATE,DELETE'),'review table closed');
  perform pg_temp.expect(not has_function_privilege('authenticated','public.vantage_credit_record_outcome_review_server(uuid,uuid,integer,integer,integer,text,text,text,uuid,boolean)','EXECUTE')
    and not has_function_privilege('anon','public.vantage_credit_outcome_reviews_snapshot_server(uuid,uuid[])','EXECUTE')
    and has_function_privilege('service_role','public.vantage_credit_record_outcome_review_server(uuid,uuid,integer,integer,integer,text,text,text,uuid,boolean)','EXECUTE'),'review RPCs server-only');
  snapshot:=public.vantage_credit_outcome_reviews_snapshot_server(actor,array[r2]);
  perform pg_temp.expect((snapshot->>'terminal')::int=1 and (snapshot->>'pending')::int=1 and snapshot->'rows'->0->>'state'='PENDING','unreviewed terminal outcome');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_outcome_reviews_snapshot_server(%L,array[%L]::uuid[])',applicant,r2))='ADMIN_ACTOR_FORBIDDEN','nonadmin cannot read review');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_outcome_review_server(%L,%L,3,3,0,%L,%L,null,%L,true)',applicant,r2,'MATCHED','PORTAL',gen_random_uuid()))='ADMIN_ACTOR_FORBIDDEN','nonadmin cannot review');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_outcome_review_server(%L,%L,3,3,0,%L,%L,null,%L,true)',actor,r2,'DISCREPANCY','PORTAL',gen_random_uuid()))='VANTAGE_OUTCOME_INVALID','discrepancy requires reason');
  k:=gen_random_uuid();
  perform public.vantage_credit_record_outcome_review_server(actor,r2,3,3,0,'DISCREPANCY','PORTAL','AMOUNT',k,true);
  perform pg_temp.expect((public.vantage_credit_record_outcome_review_server(actor,r2,3,3,0,'DISCREPANCY','PORTAL','AMOUNT',k,true)->>'replayed')::boolean,'review transport retry');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_outcome_review_server(%L,%L,3,3,0,%L,%L,null,%L,true)',actor,r2,'MATCHED','PORTAL',k))='VANTAGE_OUTCOME_CONFLICT','changed replay refused');
  snapshot:=public.vantage_credit_outcome_reviews_snapshot_server(actor,'{}');
  perform pg_temp.expect((snapshot->>'discrepancies')::int=1 and jsonb_array_length(snapshot->'rows')=0 and jsonb_array_length(snapshot->'priorities')=1,'global discrepancy independent of filters');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_outcome_review_server(%L,%L,3,3,0,%L,%L,null,%L,true)',actor,r2,'MATCHED','PORTAL',gen_random_uuid()))='VANTAGE_OUTCOME_CONFLICT','stale review revision refused');
  perform public.vantage_credit_record_outcome_review_server(actor,r2,3,3,1,'MATCHED','AUTHORIZED_MANUAL',null,gen_random_uuid(),true);
  snapshot:=public.vantage_credit_outcome_reviews_snapshot_server(actor,array[r2]);
  perform pg_temp.expect((snapshot->>'matched')::int=1 and snapshot->'rows'->0->>'state'='MATCHED' and jsonb_array_length(snapshot->'priorities')=0,'match closes review queue');
  perform pg_temp.expect(snapshot::text not like '%CASE-01%' and snapshot::text not like '%EVID-%','review snapshot has no external codes');
  perform pg_temp.expect((select count(*)=2 from private.vantage_credit_outcome_reviews where request_id=r2),'append-only review history');
  perform pg_temp.expect((select count(*)=2 from public.admin_audit_log where target_id in(select id from private.vantage_credit_outcome_reviews where request_id=r2) and action='vantage_outcome_review_recorded'),'one audit per unique review');
  perform pg_temp.expect((select count(*)=3 from public.vantage_credit_provider_events where request_id=r2),'review does not write provider events');
  perform pg_temp.expect((select count(*)=3 from public.vantage_credit_email_outbox where request_id=r2 and event_type like 'PROVIDER_UPDATE_%'),'review does not write notices');
  perform public.vantage_credit_record_provider_event_server(actor,r2,'VOID_LAST','CASE-01','CORRECT-RESULT',day,null,3,gen_random_uuid(),true);
  snapshot:=public.vantage_credit_outcome_reviews_snapshot_server(actor,array[r2]);
  perform pg_temp.expect((snapshot->>'terminal')::int=0,'voided terminal outcome excluded');
  perform public.vantage_credit_record_provider_event_server(actor,r2,'DISBURSED','CASE-01','CORRECT-AMOUNT',day,900000,4,gen_random_uuid(),true);
  snapshot:=public.vantage_credit_outcome_reviews_snapshot_server(actor,array[r2]);
  perform pg_temp.expect((snapshot->>'pending')::int=1 and (snapshot->'rows'->0->>'superseded')::boolean and (snapshot->'rows'->0->>'revision')::int=0,'corrected outcome requires fresh review');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_outcome_review_server(%L,%L,3,3,2,%L,%L,null,%L,true)',actor,r2,'MATCHED','PORTAL',gen_random_uuid()))='VANTAGE_OUTCOME_CONFLICT','old provider version refused');
  perform public.vantage_credit_record_outcome_review_server(actor,r2,5,5,0,'MATCHED','PORTAL',null,gen_random_uuid(),true);
  perform pg_temp.expect(exists(select 1 from pg_constraint where conrelid='private.vantage_credit_outcome_reviews'::regclass and confrelid='public.vantage_credit_requests'::regclass and confdeltype='c'),'request retention cascades reviews');

end $$;
rollback;
select 'Vantage provider tracking PostgreSQL contract: PASS' as result;
