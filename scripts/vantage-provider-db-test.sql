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
  r1 uuid; r2 uuid; old_req uuid;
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

  -- An expired historical request with an event: production purge must remove both.
  insert into public.vantage_credit_requests(user_id,full_name,profile_kind,entity,has_other_credits,portfolio_purchase_requested,
    requested_amount_cop,contact_phone,consent_version,consent_sha256,consent_snapshot,idempotency_key,created_at,status,decided_by,decided_at,decision_note)
  values (applicant,'Persona de Prueba','PENSIONADO','Colpensiones',false,false,1000000,'3001234567','VANTAGE-CONSENT-v2',repeat('a',64),repeat('x',80),
    'provider-case-old',now()-interval '1 year 1 day','APPROVED',actor,now()-interval '1 year 1 day','Resultado histórico de prueba')
  returning id into old_req;
  insert into public.vantage_credit_provider_events(request_id,sequence,event_type,provider_reference,evidence_reference,occurred_on,actor_user_id,idempotency_key)
  values (old_req,1,'FILED','EXPIRED-1','OLD-EVID',day-366,actor,gen_random_uuid());
  perform public.vantage_credit_purge_expired_server('{}');
  perform pg_temp.expect(not exists(select 1 from public.vantage_credit_requests where id=old_req),'expired request deleted');
  perform pg_temp.expect(not exists(select 1 from public.vantage_credit_provider_events where request_id=old_req),'external history deleted with parent');
  perform pg_temp.expect(exists(select 1 from public.vantage_credit_provider_events where request_id=r2),'active history retained');
end $$;
rollback;
select 'Vantage provider tracking PostgreSQL contract: PASS' as result;
