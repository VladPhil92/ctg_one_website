-- 0215: supervised pilot quality evidence, tied to the existing immutable preparation
-- manifest. No provider transmission, underwriting, decisions, wallet or ledger effects.
-- Retention is unchanged: the preparation and its latest quality state cascade with
-- the request. Existing rows start unreviewed, never backfilled as verified.
alter table private.vantage_credit_integration_preparations
  add column quality_revision integer not null default 0 check (quality_revision >= 0),
  add column quality_reviewed_at timestamptz,
  add column quality_checklist_version integer,
  add constraint vantage_quality_review_pair check (
    (quality_reviewed_at is null and quality_checklist_version is null)
    or (quality_reviewed_at is not null and quality_checklist_version is not null
      and quality_reviewed_at >= prepared_at and quality_revision > 0 and quality_checklist_version=1)
  );

-- A recorded review is evidence of human attestation, not a guarantee of document
-- authenticity, approval, or permission to transfer. Only the current PREPARED
-- manifest can be reviewed. A genuine manual filing can always be reconciled.
create function private.vantage_quality_state(p_request_id uuid,p_preflight jsonb)
returns jsonb language plpgsql stable set search_path='' as $$
declare prep private.vantage_credit_integration_preparations; v_status text; v_filing integer; v_recorded timestamptz;
begin
  v_status:=p_preflight->>'state';
  if v_status='PREPARED' then
    select * into prep from private.vantage_credit_integration_preparations
    where request_id=p_request_id and provider_version=(p_preflight->>'providerVersion')::integer
      and manifest_sha256=p_preflight->>'fingerprint';
    if found then
      return jsonb_build_object('qualityState',case when prep.quality_reviewed_at is not null then 'REVIEWED'
        when prep.quality_revision>0 then 'WITHDRAWN' else 'PENDING' end,
        'qualityRevision',prep.quality_revision,'qualityReviewedAt',prep.quality_reviewed_at);
    end if;
  elsif v_status='ALREADY_FILED' then
    v_filing:=private.vantage_external_incident_filing(p_request_id);
    select recorded_at into v_recorded from public.vantage_credit_provider_events
      where request_id=p_request_id and sequence=v_filing and event_type='FILED';
    select * into prep from private.vantage_credit_integration_preparations
      where request_id=p_request_id and provider_version=v_filing-1
        and quality_reviewed_at is not null and quality_reviewed_at<=v_recorded;
    if found then
      return jsonb_build_object('qualityState','FILED_REVIEWED','qualityRevision',null,'qualityReviewedAt',prep.quality_reviewed_at);
    end if;
    return jsonb_build_object('qualityState','FILED_UNREVIEWED','qualityRevision',null,'qualityReviewedAt',null);
  end if;
  return jsonb_build_object('qualityState','UNAVAILABLE','qualityRevision',null,'qualityReviewedAt',null);
end $$;
revoke all on function private.vantage_quality_state(uuid,jsonb) from public,anon,authenticated,service_role;

-- Preserve the preflight response contract (and its maximum 20 request IDs).
create or replace function public.vantage_credit_preflight_snapshot_server(p_actor_user_id uuid,p_request_ids uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_result jsonb;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_request_ids is null or cardinality(p_request_ids)>20 or array_position(p_request_ids,null) is not null
    then raise exception 'VANTAGE_PREFLIGHT_INVALID'; end if;
  with states as materialized (
    select i.id,private.vantage_credit_preflight_state(i.id) as info from (select distinct unnest(p_request_ids) as id) i
  )
  select coalesce(jsonb_agg(s.info||private.vantage_quality_state(s.id,s.info)) filter (where s.info is not null),'[]'::jsonb)
    into v_result from states s;
  return v_result;
end $$;
revoke all on function public.vantage_credit_preflight_snapshot_server(uuid,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.vantage_credit_preflight_snapshot_server(uuid,uuid[]) to service_role;

-- All four explicit assertions are required for checklist v1. An incomplete
-- checklist never saves a positive attestation. The operator can withdraw it
-- before a filing is recorded; a fresh review is a separately audited revision.
create function public.vantage_credit_record_quality_server(
  p_actor_user_id uuid,p_request_id uuid,p_expected_version integer,p_expected_fingerprint text,
  p_expected_revision integer,p_action text,p_checks jsonb,p_confirmed boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_state jsonb; prep private.vantage_credit_integration_preparations; v_reviewed boolean;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_confirmed is not true or p_request_id is null or p_expected_version is null
    or p_expected_version not between 0 and 29 or p_expected_fingerprint is null
    or p_expected_fingerprint !~ '^[0-9a-f]{64}$' or p_expected_revision is null or p_expected_revision not between 0 and 2147483646
    or p_action is null or p_action not in ('REVIEW','WITHDRAW')
    or (p_action='REVIEW' and p_checks is distinct from
      '{"identityMatch":true,"incomeDocuments":true,"requirementsReviewed":true,"authorizedChannel":true}'::jsonb)
    or (p_action='WITHDRAW' and p_checks is distinct from '{}'::jsonb)
    then raise exception 'VANTAGE_QUALITY_INVALID'; end if;
  -- Same lock used by preparation, corrections and manual provider events.
  perform 1 from public.vantage_credit_requests where id=p_request_id for update;
  if not found then raise exception 'VANTAGE_NOT_FOUND'; end if;
  v_state:=private.vantage_credit_preflight_state(p_request_id);
  if v_state->>'state' is distinct from 'PREPARED'
    or (v_state->>'providerVersion')::integer is distinct from p_expected_version
    or v_state->>'fingerprint' is distinct from p_expected_fingerprint
    then raise exception 'VANTAGE_QUALITY_CONFLICT'; end if;
  select * into prep from private.vantage_credit_integration_preparations
    where request_id=p_request_id and provider_version=p_expected_version for update;
  if not found or prep.manifest_sha256 is distinct from p_expected_fingerprint
    then raise exception 'VANTAGE_QUALITY_CONFLICT'; end if;
  v_reviewed:=prep.quality_reviewed_at is not null;
  -- Only the immediately preceding successful action can be replayed.
  if prep.quality_revision::bigint=p_expected_revision::bigint+1 and v_reviewed=(p_action='REVIEW') then
    return jsonb_build_object('replayed',true,'quality',private.vantage_quality_state(p_request_id,v_state));
  end if;
  if prep.quality_revision<>p_expected_revision or v_reviewed=(p_action='REVIEW')
    then raise exception 'VANTAGE_QUALITY_CONFLICT'; end if;
  update private.vantage_credit_integration_preparations set
    quality_revision=quality_revision+1,
    quality_reviewed_at=case when p_action='REVIEW' then now() else null end,
    quality_checklist_version=case when p_action='REVIEW' then 1 else null end
    where id=prep.id;
  insert into public.admin_audit_log(admin_id,action,target_table,target_id,details)
    values(p_actor_user_id,case when p_action='REVIEW' then 'vantage_pilot_quality_reviewed' else 'vantage_pilot_quality_withdrawn' end,
      'vantage_credit_integration_preparations',prep.id,jsonb_build_object('revision',p_expected_revision+1,'checklistVersion',1));
  return jsonb_build_object('replayed',false,'quality',private.vantage_quality_state(p_request_id,v_state));
end $$;
revoke all on function public.vantage_credit_record_quality_server(uuid,uuid,integer,text,integer,text,jsonb,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.vantage_credit_record_quality_server(uuid,uuid,integer,text,integer,text,jsonb,boolean) to service_role;

-- Global coverage uses effective filing and the attestation before its local recording.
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
      max(sequence) filter (where event_type = 'FILED') as filed_sequence,
      max(recorded_at) filter (where event_type = 'FILED') as filed_recorded_at,
      max(occurred_on) filter (where event_type in ('PROVIDER_APPROVED','PROVIDER_REJECTED')) as response_on,
      bool_or(event_type = 'PROVIDER_APPROVED') as approved,
      bool_or(event_type = 'PROVIDER_REJECTED') as rejected,
      max(disbursed_amount_cop) filter (where event_type = 'DISBURSED') as disbursed_cop,
      max(recorded_at) as last_recorded_at
    from effective group by request_id
  ), cases as (
    select r.*, e.filed_on, e.response_on, e.approved, e.rejected, e.disbursed_cop,
      exists(select 1 from private.vantage_credit_integration_preparations prep where prep.request_id=r.id
        and prep.provider_version=e.filed_sequence-1 and prep.quality_reviewed_at is not null
        and prep.quality_reviewed_at<=e.filed_recorded_at) as filed_reviewed,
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
    'quality',jsonb_build_object(
      'filedReviewed',count(*) filter (where filed_on is not null and filed_reviewed),
      'filedUnreviewed',count(*) filter (where filed_on is not null and not filed_reviewed)),
    'notifications',(select to_jsonb(mail) from mail)
  ) into v_result from prioritized;
  return v_result;
end $$;
revoke all on function public.vantage_credit_operations_snapshot_server(uuid) from public, anon, authenticated, service_role;
grant execute on function public.vantage_credit_operations_snapshot_server(uuid) to service_role;
comment on function public.vantage_credit_operations_snapshot_server(uuid) is
  'Superadmin only; retained Vantage request aggregates and 12 oldest overdue priorities, based on effective manual external attestations.';
