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
  ('4e000000-0000-0000-0000-000000000001','incident-admin@example.test'),
  ('4e000000-0000-0000-0000-000000000002','incident-user@example.test');
insert into public.profiles(id,email) select id,email from auth.users where email in ('incident-admin@example.test','incident-user@example.test') on conflict do nothing;
update public.profiles set role='admin' where id='4e000000-0000-0000-0000-000000000001';
insert into private.ctg_superadmin_owner(singleton,user_id) values (true,'4e000000-0000-0000-0000-000000000001');
insert into public.investment_participant_profiles(user_id,investment_role) values ('4e000000-0000-0000-0000-000000000001','SUPER_ADMIN')
  on conflict (user_id) do update set investment_role='SUPER_ADMIN';
insert into private.verified_identity_people(fingerprint,user_id)
  values (repeat('c',64),'4e000000-0000-0000-0000-000000000002');
update public.profiles set kyc_status='verified' where id='4e000000-0000-0000-0000-000000000002';
select set_config('request.jwt.claim.role','service_role',true);

do $$
declare
 actor uuid := '4e000000-0000-0000-0000-000000000001';
 applicant uuid := '4e000000-0000-0000-0000-000000000002';
 r uuid; old_r uuid; i uuid:=gen_random_uuid(); i2 uuid:=gen_random_uuid(); snap jsonb;
 day date:=(now() at time zone 'America/Bogota')::date;
 consent text:=repeat('synthetic consent for study only. ',3);
begin
 perform pg_temp.expect(not has_table_privilege('authenticated','private.vantage_credit_external_incidents','SELECT')
  and not has_table_privilege('service_role','private.vantage_credit_external_incidents','SELECT,INSERT,UPDATE,DELETE'),'closed private table');
 perform pg_temp.expect(not has_function_privilege('anon','public.vantage_credit_incidents_snapshot_server(uuid,uuid[],boolean)','EXECUTE')
  and not has_function_privilege('authenticated','public.vantage_credit_record_incident_server(uuid,uuid,uuid,text,text,text,date,integer,boolean)','EXECUTE')
  and has_function_privilege('service_role','public.vantage_credit_record_incident_server(uuid,uuid,uuid,text,text,text,date,integer,boolean)','EXECUTE'),'RPC service only');
 insert into public.vantage_credit_requests(user_id,full_name,profile_kind,entity,has_other_credits,portfolio_purchase_requested,
   requested_amount_cop,contact_phone,consent_version,consent_sha256,consent_snapshot,idempotency_key,status,decided_by,decided_at,decision_note)
 values(applicant,'Synthetic Person','PENSIONADO','Colpensiones',false,false,1000000,'3001234567','VANTAGE-CONSENT-v2',
   encode(sha256(convert_to(consent,'UTF8')),'hex'),consent,'incident-test-one','APPROVED',actor,now(),'Internal synthetic note') returning id into r;
 perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_incident_server(%L,%L,%L,%L,%L,%L,%L,1,true)',
  actor,r,i,'OPEN','DOCUMENT_OBSERVATION','SYNTH-OPEN',day))='VANTAGE_INCIDENT_CONFLICT','requires recorded filing');
 perform public.vantage_credit_record_provider_event_server(actor,r,'FILED','INCIDENT-SYNTH','FILE-SYNTH',day,null,0,gen_random_uuid(),true);
 perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_incident_server(%L,%L,%L,%L,%L,%L,%L,1,true)',
  applicant,r,i,'OPEN','DOCUMENT_OBSERVATION','SYNTH-OPEN',day))='ADMIN_ACTOR_FORBIDDEN','admin check');
 perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_incident_server(%L,%L,%L,%L,%L,%L,%L,1,true)',
  actor,r,i,'OPEN','DOCUMENT_OBSERVATION','123456789',day))='VANTAGE_INCIDENT_INVALID','no numeric only code');
 perform public.vantage_credit_record_incident_server(actor,r,i,'OPEN','DOCUMENT_OBSERVATION','SYNTH-OPEN',day,1,true);
 perform pg_temp.expect((public.vantage_credit_record_incident_server(actor,r,i,'OPEN','DOCUMENT_OBSERVATION','SYNTH-OPEN',day,1,true)->>'replayed')::boolean,'open idempotent');
 perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_incident_server(%L,%L,%L,%L,%L,%L,%L,1,true)',
  actor,r,i2,'OPEN','FOLLOWUP','SYNTH-OTHER',day))='VANTAGE_INCIDENT_CONFLICT','one open per request');
 snap:=public.vantage_credit_incidents_snapshot_server(actor,array[r],true);
 perform pg_temp.expect((snap->>'pending')::int=1 and (snap->>'overdue')::int=0 and snap->'incidents'->0->>'evidence'='SYNTH-OPEN','admin history and global count');
 perform pg_temp.expect(snap->'alerts'->0->>'requestId'=r::text and (snap->'alerts')::text not like '%SYNTH-OPEN%','global alert privacy');
 snap:=public.vantage_credit_incidents_snapshot_server(applicant,array[r],false);
 perform pg_temp.expect(snap=jsonb_build_object('pendingRequestIds',jsonb_build_array(r)),'owner sees only own pending ID');
 perform pg_temp.expect(public.vantage_credit_incidents_snapshot_server(actor,array[r],false)=jsonb_build_object('pendingRequestIds','[]'::jsonb),'other owner no read');
 -- 0214: no reminder before its deadline; repeated claims cannot duplicate an intent.
 perform pg_temp.expect(not has_function_privilege('authenticated','private.vantage_followup_due()','EXECUTE')
   and not has_function_privilege('anon','public.claim_vantage_credit_emails(integer,integer)','EXECUTE')
   and has_function_privilege('service_role','public.claim_vantage_credit_emails(integer,integer)','EXECUTE'),'worker-only follow-up');
 perform pg_temp.expect((select count(*)=1 from public.vantage_credit_email_outbox where request_id=r
   and event_type='INCIDENT_OPEN_'||i::text and recipient_user_id=applicant and audience='APPLICANT'),'one generic incident notice after replay');
 perform pg_temp.expect(not exists(select 1 from private.vantage_followup_due() d where d.request_id=r),'nothing due before deadline');
 update private.vantage_credit_external_incidents set due_at=now()-interval '1 second' where id=i;
 update public.vantage_credit_provider_events set recorded_at=now()-interval '120 hours 1 second' where request_id=r and sequence=1;
 perform pg_temp.expect((select count(*)=2 from private.vantage_followup_due() d where d.request_id=r),'incident and response are due');
 perform * from public.claim_vantage_credit_emails(100,120);
 perform * from public.claim_vantage_credit_emails(100,120);
 perform pg_temp.expect((select count(*)=2 from public.vantage_credit_email_outbox where request_id=r
   and event_type ~ '^(INCIDENT_OVERDUE_|FOLLOWUP_)' and audience='ADMIN' and recipient_user_id=actor),'exactly two admin reminders across repeated runs');
 perform pg_temp.expect(not exists(select 1 from public.vantage_credit_email_outbox where request_id=r
   and event_type ~ '^(INCIDENT_OVERDUE_|FOLLOWUP_)' and (audience<>'ADMIN' or recipient_user_id<>actor)),'no owner or other recipient for escalation');
 -- Simulate an expired lease; the now-obsolete response reminder must not be leased again.
 update public.vantage_credit_email_outbox set lease_expires_at=now()-interval '1 second'
   where request_id=r and event_type='FOLLOWUP_FILED_1' and status='PROCESSING';
 -- Genuine provider facts must still be recordable with a pending incidence.
 perform public.vantage_credit_record_provider_event_server(actor,r,'PROVIDER_APPROVED','INCIDENT-SYNTH','APPROVE-SYNTH',day,null,1,gen_random_uuid(),true);
 perform * from public.claim_vantage_credit_emails(100,120);
 perform pg_temp.expect((select status='SENT' and provider_message_id='skipped:no-longer-due'
   from public.vantage_credit_email_outbox where request_id=r and event_type='FOLLOWUP_FILED_1'),'obsolete response intent skipped');
 update public.vantage_credit_provider_events set recorded_at=now()-interval '120 hours 1 second' where request_id=r and sequence=2;
 perform * from public.claim_vantage_credit_emails(100,120);
 perform pg_temp.expect((select count(*)=1 from public.vantage_credit_email_outbox where request_id=r
   and event_type='FOLLOWUP_PROVIDER_APPROVED_2' and recipient_user_id=actor),'new effective stage gets its own reminder');
 perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_incident_server(%L,%L,%L,%L,null,%L,%L,1,true)',
  actor,r,i,'RESOLVED','SYNTH-CLOSED',day))='VANTAGE_INCIDENT_CONFLICT','stale provider version blocked');
 perform public.vantage_credit_record_incident_server(actor,r,i,'RESOLVED',null,'SYNTH-CLOSED',day,2,true);
 perform pg_temp.expect((public.vantage_credit_record_incident_server(actor,r,i,'RESOLVED',null,'SYNTH-CLOSED',day,2,true)->>'replayed')::boolean,'close idempotent');
 perform pg_temp.expect(public.vantage_credit_incidents_snapshot_server(applicant,array[r],false)=jsonb_build_object('pendingRequestIds','[]'::jsonb),'resolved owner notice cleared');
 perform pg_temp.expect((select count(*)=1 from public.vantage_credit_email_outbox where request_id=r
   and event_type='INCIDENT_RESOLVED_'||i::text and recipient_user_id=applicant),'close replay one owner notice');
 update public.vantage_credit_email_outbox set lease_expires_at=now()-interval '1 second'
   where request_id=r and event_type='INCIDENT_OVERDUE_'||i::text and status='PROCESSING';
 perform * from public.claim_vantage_credit_emails(100,120);
 perform pg_temp.expect((select provider_message_id='skipped:no-longer-due' from public.vantage_credit_email_outbox
   where request_id=r and event_type='INCIDENT_OVERDUE_'||i::text),'closed incident escalation skipped');
 perform public.vantage_credit_record_incident_server(actor,r,i2,'OPEN','FOLLOWUP','SYNTH-FOLLOWUP',day,2,true);
 perform public.vantage_credit_record_provider_event_server(actor,r,'VOID_LAST','INCIDENT-SYNTH','VOID-APPROVAL',day,null,2,gen_random_uuid(),true);
 perform public.vantage_credit_record_provider_event_server(actor,r,'VOID_LAST','INCIDENT-SYNTH','VOID-FILING',day,null,3,gen_random_uuid(),true);
 perform pg_temp.expect(public.vantage_credit_incidents_snapshot_server(applicant,array[r],false)=jsonb_build_object('pendingRequestIds','[]'::jsonb),'void filing hides stale owner alert');
 perform pg_temp.expect(not exists(select 1 from private.vantage_followup_due() d where d.request_id=r and d.event_type like 'FOLLOWUP_%'),'voided filing and approval never trigger external follow-up');
 snap:=public.vantage_credit_incidents_snapshot_server(actor,array[]::uuid[],true);
 perform pg_temp.expect((snap->>'pending')::int=1 and (snap->'alerts'->0->>'caseCurrent')::boolean=false,'stale filing stays in admin queue');
 perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_record_incident_server(%L,%L,%L,%L,null,%L,%L,4,true)',
  actor,r,i2,'RESOLVED','SYNTH-CLOSED',day))='VANTAGE_INCIDENT_CONFLICT','voided filing cannot resolve');
 perform public.vantage_credit_record_incident_server(actor,r,i2,'WITHDRAWN',null,'SYNTH-WITHDRAW',day,4,true);
 perform pg_temp.expect((select count(*)=4 from public.vantage_credit_provider_events where request_id=r),'incidents did not create provider facts');
 perform pg_temp.expect((select count(*)=4 from public.admin_audit_log where target_id in(i,i2) and action='vantage_external_incident_recorded'),'one minimal audit per transition');
 perform pg_temp.expect((select count(*)=2 from private.vantage_credit_external_incidents where request_id=r),'history retained');
 insert into public.vantage_credit_requests(user_id,full_name,profile_kind,entity,has_other_credits,portfolio_purchase_requested,
 requested_amount_cop,contact_phone,consent_version,consent_sha256,consent_snapshot,idempotency_key,status,decided_by,decided_at,decision_note,created_at)
 values(applicant,'Synthetic Person','PENSIONADO','Colpensiones',false,false,1000000,'3001234567','VANTAGE-CONSENT-v2',
 repeat('a',64),consent,'incident-expired','APPROVED',actor,now()-interval '1 year 1 day','Historical synthetic note',now()-interval '1 year 1 day') returning id into old_r;
 insert into public.vantage_credit_provider_events(request_id,sequence,event_type,provider_reference,evidence_reference,occurred_on,actor_user_id,idempotency_key)
 values(old_r,1,'FILED','HISTORICAL-SYNTH','HISTORICAL-PROOF',day-370,actor,gen_random_uuid());
 insert into private.vantage_credit_external_incidents(id,request_id,filing_sequence,opened_provider_version,kind,opened_evidence,occurred_on)
 values(gen_random_uuid(),old_r,1,1,'FOLLOWUP','HISTORICAL-CASE',day-370);
 perform pg_temp.expect(not exists(select 1 from private.vantage_followup_due() d where d.request_id=old_r),'expired requests excluded');
 perform public.vantage_credit_purge_expired_server('{}');
 perform pg_temp.expect(not exists(select 1 from private.vantage_credit_external_incidents where request_id=old_r),'retention cascades');
end $$;
rollback;
select 'Vantage external incidents and escalation PostgreSQL contract: PASS' as result;
