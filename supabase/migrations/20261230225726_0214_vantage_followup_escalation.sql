-- 0214: bounded automated follow-up using the existing transactional email queue.
-- No external integration, lender contact, document transfer, credit decision or ledger write.
alter table public.vantage_credit_email_outbox
  drop constraint vantage_credit_email_outbox_event_type_check,
  add constraint vantage_credit_email_outbox_event_type_check check (
    event_type in ('REQUESTED','IN_STUDY','APPROVED','REJECTED')
    or event_type ~ '^PROVIDER_UPDATE_([1-9]|[12][0-9]|30)$'
    or event_type ~ '^CORRECTION_(OPEN|SUBMITTED|ACCEPTED|REJECTED|WITHDRAWN)_[0-9a-f-]{36}$'
    or event_type ~ '^INCIDENT_(OPEN|RESOLVED|WITHDRAWN|OVERDUE)_[0-9a-f-]{36}$'
    or event_type ~ '^FOLLOWUP_(FILED|PROVIDER_APPROVED)_([1-9]|[12][0-9]|30)$'
  );
alter table public.vantage_credit_email_outbox
  drop constraint vantage_email_audience_event,
  add constraint vantage_email_audience_event check (
    (audience='APPLICANT' and event_type !~ '^(INCIDENT_OVERDUE_|FOLLOWUP_)')
    or (audience='ADMIN' and (event_type='REQUESTED'
      or event_type ~ '^CORRECTION_SUBMITTED_[0-9a-f-]{36}$'
      or event_type ~ '^INCIDENT_OVERDUE_[0-9a-f-]{36}$'
      or event_type ~ '^FOLLOWUP_(FILED|PROVIDER_APPROVED)_([1-9]|[12][0-9]|30)$'))
  );

-- Generic owner notice on NEW incident transitions only; no historical backfill.
create function private.vantage_incident_notice()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and new.status=old.status then return new; end if;
  insert into public.vantage_credit_email_outbox(request_id,event_type,audience,recipient_user_id)
    select r.id,'INCIDENT_'||new.status||'_'||new.id::text,'APPLICANT',r.user_id
    from public.vantage_credit_requests r
    where r.id=new.request_id and r.created_at>=now()-interval '1 year'
    on conflict(request_id,event_type,recipient_user_id) do nothing;
  return new;
end $$;
revoke all on function private.vantage_incident_notice() from public,anon,authenticated,service_role;
create trigger vantage_incident_notice after insert or update of status on private.vantage_credit_external_incidents
  for each row execute function private.vantage_incident_notice();

-- Current effective external event, not the latest event if that event was voided.
-- Open administrative incidents (including those linked to an annulled filing) need
-- human cleanup. External follow-up stops on rejection/disbursement/no active filing.
create function private.vantage_followup_due()
returns table(request_id uuid,event_type text,due_at timestamptz)
language sql stable set search_path='' as $$
  select r.id,'INCIDENT_OVERDUE_'||i.id::text,i.due_at
  from private.vantage_credit_external_incidents i
  join public.vantage_credit_requests r on r.id=i.request_id
  where i.status='OPEN' and i.due_at<=now()
    and r.status='APPROVED' and r.created_at>=now()-interval '1 year'
  union all
  select r.id,'FOLLOWUP_'||e.event_type||'_'||e.sequence::text,e.recorded_at+interval '120 hours'
  from public.vantage_credit_requests r
  cross join lateral (
    select p.event_type,p.sequence,p.recorded_at
    from public.vantage_credit_provider_events p
    where p.request_id=r.id and p.event_type<>'VOID_LAST'
      and not exists(select 1 from public.vantage_credit_provider_events v
        where v.request_id=p.request_id and v.voids_sequence=p.sequence)
    order by p.sequence desc limit 1
  ) e
  where r.status='APPROVED' and r.created_at>=now()-interval '1 year'
    and e.event_type in ('FILED','PROVIDER_APPROVED')
    and e.recorded_at<=now()-interval '120 hours'
$$;
revoke all on function private.vantage_followup_due() from public,anon,authenticated,service_role;

-- Match the canonical superadmin owner, not just a user-editable claim or stale role.
create function private.vantage_followup_recipients()
returns table(user_id uuid) language sql stable set search_path='' as $$
  select o.user_id from private.ctg_superadmin_owner o
    join public.profiles p on p.id=o.user_id and p.role='admin'
    join public.investment_participant_profiles a on a.user_id=o.user_id and a.investment_role='SUPER_ADMIN'
  where o.singleton
$$;
revoke all on function private.vantage_followup_recipients() from public,anon,authenticated,service_role;

-- Existing scheduled worker already calls this RPC. Compute at claim time (no new
-- cron/secret). Once per incident or effective external sequence and recipient;
-- retries share the same queue ID/lease. At most 50 new intents and 50 stale
-- intents closed per run. Generic notices remain safe if state changes after claim.
create or replace function public.claim_vantage_credit_emails(p_limit integer default 25,p_lease_seconds integer default 120)
returns table(id uuid, recipient_user_id uuid, audience text, event_type text, attempt_count integer, lease_token uuid)
language plpgsql security definer set search_path='' as $$
begin
  if p_limit is null or p_limit<1 or p_limit>100 then raise exception 'p_limit must be between 1 and 100'; end if;
  if p_lease_seconds is null or p_lease_seconds<30 or p_lease_seconds>900 then raise exception 'p_lease_seconds must be between 30 and 900'; end if;
  with due as materialized (select * from private.vantage_followup_due()),
  recipients as materialized (select * from private.vantage_followup_recipients()),
  stale as (
    select o.id from public.vantage_credit_email_outbox o
    where o.status in ('QUEUED','PROCESSING') and (o.lease_expires_at is null or o.lease_expires_at<=now())
      and o.event_type ~ '^(INCIDENT_OVERDUE_|FOLLOWUP_)'
      and (not exists(select 1 from due d where d.request_id=o.request_id and d.event_type=o.event_type)
        or not exists(select 1 from recipients a where a.user_id=o.recipient_user_id))
    order by o.created_at,o.id for update of o skip locked limit 50
  )
  update public.vantage_credit_email_outbox o set status='SENT',sent_at=now(),provider_message_id='skipped:no-longer-due',
    lease_token=null,lease_expires_at=null,last_error=null
  from stale s where o.id=s.id;

  insert into public.vantage_credit_email_outbox(request_id,event_type,audience,recipient_user_id)
    select d.request_id,d.event_type,'ADMIN',a.user_id
    from private.vantage_followup_due() d cross join private.vantage_followup_recipients() a
    where not exists(select 1 from public.vantage_credit_email_outbox o where o.request_id=d.request_id
      and o.event_type=d.event_type and o.recipient_user_id=a.user_id)
    order by d.due_at,d.request_id,d.event_type,a.user_id limit 50
    on conflict on constraint vantage_email_unique_intent do nothing;

  return query
  with due as materialized (select * from private.vantage_followup_due()),
  recipients as materialized (select * from private.vantage_followup_recipients()),
  candidates as (
    select o.id from public.vantage_credit_email_outbox o
    join public.vantage_credit_requests r on r.id=o.request_id
    where r.created_at>=now()-interval '1 year'
      and o.status in ('QUEUED','PROCESSING') and o.available_at<=now()
      and (o.lease_expires_at is null or o.lease_expires_at<=now())
      and (o.event_type !~ '^(INCIDENT_OVERDUE_|FOLLOWUP_)'
        or (exists(select 1 from due d where d.request_id=o.request_id and d.event_type=o.event_type)
          and exists(select 1 from recipients a where a.user_id=o.recipient_user_id)))
    order by o.available_at,o.created_at,o.id for update of o skip locked limit p_limit
  )
  update public.vantage_credit_email_outbox o set status='PROCESSING',lease_token=gen_random_uuid(),
    lease_expires_at=now()+make_interval(secs=>p_lease_seconds),attempt_count=o.attempt_count+1
  from candidates c where o.id=c.id
  returning o.id,o.recipient_user_id,o.audience,o.event_type,o.attempt_count,o.lease_token;
end $$;
revoke all on function public.claim_vantage_credit_emails(integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.claim_vantage_credit_emails(integer,integer) to service_role;

-- Existing protected operational dashboard includes both new owner and admin notices.
create or replace function public.vantage_credit_operations_snapshot_server(p_actor_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := now(); v_result jsonb;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  with retained as materialized (
    select r.id, r.status, r.created_at, r.updated_at, r.decided_at
    from public.vantage_credit_requests r where r.created_at >= v_now - interval '1 year'
  ), effective as materialized (
    select e.request_id, e.event_type, e.sequence, e.occurred_on, e.recorded_at, e.disbursed_amount_cop
    from retained r join public.vantage_credit_provider_events e on r.id = e.request_id
    where r.status = 'APPROVED' and e.event_type <> 'VOID_LAST'
      and not exists (select 1 from public.vantage_credit_provider_events c
        where c.request_id = e.request_id and c.voids_sequence = e.sequence)
  ), external as (
    select request_id,
      max(occurred_on) filter (where event_type = 'FILED') as filed_on,
      max(occurred_on) filter (where event_type in ('PROVIDER_APPROVED','PROVIDER_REJECTED')) as response_on,
      bool_or(event_type = 'PROVIDER_APPROVED') as approved,
      bool_or(event_type = 'PROVIDER_REJECTED') as rejected,
      max(disbursed_amount_cop) filter (where event_type = 'DISBURSED') as disbursed_cop,
      max(recorded_at) as last_recorded_at
    from effective group by request_id
  ), cases as (
    select r.*, e.filed_on, e.response_on, e.approved, e.rejected, e.disbursed_cop,
      case when r.status <> 'APPROVED' then r.status
           when e.disbursed_cop is not null then 'DISBURSED'
           when e.rejected then 'PROVIDER_REJECTED'
           when e.approved then 'AWAITING_DISBURSEMENT'
           when e.filed_on is not null then 'AWAITING_PROVIDER'
           else 'AWAITING_FILING' end as stage,
      case when r.status = 'REQUESTED' then r.created_at
           when r.status = 'IN_STUDY' then r.updated_at
           when r.status = 'APPROVED' then coalesce(e.last_recorded_at,r.decided_at,r.updated_at)
           else r.updated_at end as stage_since
    from retained r left join external e on e.request_id = r.id
  ), prioritized as materialized (
    select c.*,
      greatest(0, floor(extract(epoch from (v_now - c.stage_since)) / 3600))::integer as elapsed_hours,
      case c.stage when 'REQUESTED' then 48 when 'IN_STUDY' then 72
        when 'AWAITING_FILING' then 48 when 'AWAITING_PROVIDER' then 120
        when 'AWAITING_DISBURSEMENT' then 120 else null end as target_hours
    from cases c
  ), alerts as materialized (
    select id, status, stage, elapsed_hours, target_hours
    from prioritized where target_hours is not null and elapsed_hours >= target_hours
  ), mail as (
    select count(*) filter (where o.status = 'QUEUED') as queued,
      count(*) filter (where o.status = 'PROCESSING') as processing,
      count(*) filter (where o.status = 'FAILED') as failed,
      count(*) filter (where o.status = 'SENT' and coalesce(o.provider_message_id,'') not like 'skipped:%') as accepted,
      count(*) filter (where o.status = 'SENT' and o.provider_message_id like 'skipped:%') as skipped
    from retained r join public.vantage_credit_email_outbox o on o.request_id = r.id
    where o.event_type ~ '^(PROVIDER_UPDATE_|INCIDENT_|FOLLOWUP_)'
  )
  select jsonb_build_object(
    'asOf',v_now,'total',count(*),
    'studyApproved',count(*) filter (where status = 'APPROVED'),
    'filed',count(*) filter (where filed_on is not null),
    'providerApproved',count(*) filter (where approved),
    'providerRejected',count(*) filter (where rejected),
    'disbursed',count(*) filter (where disbursed_cop is not null),
    'disbursedCop',coalesce(sum(disbursed_cop),0),
    'pending',count(*) filter (where target_hours is not null),
    'overdue',(select count(*) from alerts),
    'averageStudyHours',round(avg(extract(epoch from (decided_at-created_at))/3600)
      filter (where status in ('APPROVED','REJECTED') and decided_at >= created_at),1),
    'studySample',count(*) filter (where status in ('APPROVED','REJECTED') and decided_at >= created_at),
    'averageProviderDays',round(avg(response_on-filed_on) filter (where response_on >= filed_on),1),
    'providerSample',count(*) filter (where response_on >= filed_on),
    'stages',jsonb_build_object(
      'REQUESTED',count(*) filter (where stage='REQUESTED'),
      'IN_STUDY',count(*) filter (where stage='IN_STUDY'),
      'AWAITING_FILING',count(*) filter (where stage='AWAITING_FILING'),
      'AWAITING_PROVIDER',count(*) filter (where stage='AWAITING_PROVIDER'),
      'AWAITING_DISBURSEMENT',count(*) filter (where stage='AWAITING_DISBURSEMENT')),
    'alerts',coalesce((select jsonb_agg(jsonb_build_object('requestId',a.id,'status',a.status,'stage',a.stage,
      'elapsedHours',a.elapsed_hours,'targetHours',a.target_hours)
      order by a.elapsed_hours-a.target_hours desc,a.id)
      from (select * from alerts order by elapsed_hours-target_hours desc,id limit 12) a),'[]'::jsonb),
    'notifications',(select to_jsonb(mail) from mail)
  ) into v_result from prioritized;
  return v_result;
end $$;
revoke all on function public.vantage_credit_operations_snapshot_server(uuid) from public, anon, authenticated, service_role;
grant execute on function public.vantage_credit_operations_snapshot_server(uuid) to service_role;
comment on function public.vantage_credit_operations_snapshot_server(uuid) is
  'Superadmin only; retained Vantage request aggregates and 12 oldest overdue priorities, based on effective manual external attestations.';
