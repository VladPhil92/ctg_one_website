-- 0210: Vantage operational automation. Only manual external attestations from 0208
-- produce notices. No backfill, provider integration, payments, or new credit decisions.
-- Reuse the generic email worker and its per-request durable idempotency key.
alter table public.vantage_credit_email_outbox
  drop constraint vantage_credit_email_outbox_event_type_check,
  add constraint vantage_credit_email_outbox_event_type_check check (
    event_type in ('REQUESTED', 'IN_STUDY', 'APPROVED', 'REJECTED')
    or event_type ~ '^PROVIDER_UPDATE_([1-9]|[12][0-9]|30)$'
  );

create function private.vantage_provider_enqueue_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Sequence is immutable and unique per request (including corrections). No outcome,
  -- amount or external reference is copied into the outbox; audience is the applicant only.
  insert into public.vantage_credit_email_outbox(request_id, event_type, audience, recipient_user_id)
    select r.id, 'PROVIDER_UPDATE_' || new.sequence::text, 'APPLICANT', r.user_id
    from public.vantage_credit_requests r
    where r.id = new.request_id and r.created_at >= now() - interval '1 year'
    on conflict (request_id, event_type, recipient_user_id) do nothing;
  return new;
end $$;
revoke all on function private.vantage_provider_enqueue_email() from public, anon, authenticated, service_role;
create trigger vantage_credit_provider_enqueue_email
  after insert on public.vantage_credit_provider_events
  for each row execute function private.vantage_provider_enqueue_email();

-- Do not claim notices for expired requests even if file deletion temporarily delays their purge.
create or replace function public.claim_vantage_credit_emails(p_limit integer default 25, p_lease_seconds integer default 120)
returns table(id uuid, recipient_user_id uuid, audience text, event_type text, attempt_count integer, lease_token uuid)
language plpgsql security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'p_limit must be between 1 and 100'; end if;
  if p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 900 then
    raise exception 'p_lease_seconds must be between 30 and 900'; end if;
  return query
  with candidates as (
    select o.id from public.vantage_credit_email_outbox o
    join public.vantage_credit_requests r on r.id = o.request_id
    where r.created_at >= now() - interval '1 year'
      and o.status in ('QUEUED', 'PROCESSING') and o.available_at <= now()
      and (o.lease_expires_at is null or o.lease_expires_at <= now())
    order by o.available_at, o.created_at, o.id
    for update of o skip locked limit p_limit
  )
  update public.vantage_credit_email_outbox o
  set status = 'PROCESSING', lease_token = gen_random_uuid(),
      lease_expires_at = now() + make_interval(secs => p_lease_seconds), attempt_count = o.attempt_count + 1
  from candidates c where o.id = c.id
  returning o.id, o.recipient_user_id, o.audience, o.event_type, o.attempt_count, o.lease_token;
end $$;
revoke all on function public.claim_vantage_credit_emails(integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.claim_vantage_credit_emails(integer, integer) to service_role;

-- Global operational read model, independent of the paginated view. Expired rows
-- are excluded even if the retention sweep is delayed. Current effective events
-- exclude any event voided by a correction; disbursements are never double-counted.
-- The elapsed-hours targets are INTERNAL follow-up priorities only, not contractual
-- processing deadlines or claims about Vantage. No side effects, no personal fields.
create function public.vantage_credit_operations_snapshot_server(p_actor_user_id uuid)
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
    where o.event_type ~ '^PROVIDER_UPDATE_([1-9]|[12][0-9]|30)$'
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
