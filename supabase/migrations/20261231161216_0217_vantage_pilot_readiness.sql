-- 0217: internal, revocable pilot acceptance. It never enables intake,
-- grants credit, transfers data to Vantage, or changes financial balances.
-- All gates use the retained population, independent of the admin's queue page.
create function private.vantage_pilot_readiness_evidence()
returns jsonb language sql stable set search_path='' as $$
  with retained as materialized (
    select id,status,created_at,updated_at,decided_at from public.vantage_credit_requests
    where created_at>=now()-interval '1 year'
  ), cases as materialized (
    select r.*, coalesce(h.version,0) as version, e.event_type, e.sequence,
      f.sequence as filing, coalesce(q.revision,0) as quality_revision,
      coalesce(v.revision,0) as review_revision, coalesce(v.disposition,'PENDING') as review,
      c.unresolved, c.versions as corrections, i.open_count, i.versions as incidents,
      case r.status when 'REQUESTED' then now()-r.created_at>=interval '48 hours'
        when 'IN_STUDY' then now()-r.updated_at>=interval '72 hours'
        when 'APPROVED' then case
          when e.event_type in ('DISBURSED','PROVIDER_REJECTED') then false
          when e.event_type in ('FILED','PROVIDER_APPROVED') then now()-e.recorded_at>=interval '120 hours'
          else now()-coalesce(e.recorded_at,r.decided_at,r.updated_at)>=interval '48 hours' end
        else false end as overdue
    from retained r
    left join lateral (select max(sequence) as version from public.vantage_credit_provider_events where request_id=r.id) h on true
    left join lateral (
      select x.sequence,x.event_type,x.recorded_at from public.vantage_credit_provider_events x
      where x.request_id=r.id and x.event_type<>'VOID_LAST'
        and not exists(select 1 from public.vantage_credit_provider_events z where z.request_id=x.request_id and z.voids_sequence=x.sequence)
      order by x.sequence desc limit 1
    ) e on r.status='APPROVED'
    left join lateral (
      select x.sequence,x.recorded_at from public.vantage_credit_provider_events x
      where x.request_id=r.id and x.event_type='FILED'
        and not exists(select 1 from public.vantage_credit_provider_events z where z.request_id=x.request_id and z.voids_sequence=x.sequence)
      order by x.sequence desc limit 1
    ) f on r.status='APPROVED'
    left join lateral (
      select p.quality_revision as revision from private.vantage_credit_integration_preparations p
      where p.request_id=r.id and p.provider_version=f.sequence-1
        and p.quality_reviewed_at is not null and p.quality_reviewed_at<=f.recorded_at
    ) q on true
    left join lateral (
      select x.revision,x.disposition from private.vantage_credit_outcome_reviews x
      where x.request_id=r.id and x.provider_version=h.version and x.outcome_sequence=e.sequence
      order by x.revision desc limit 1
    ) v on true
    cross join lateral (
      select count(*) filter(where x.status in ('OPEN','SUBMITTED','REJECTED') and r.status in ('REQUESTED','IN_STUDY')) as unresolved,
        coalesce(jsonb_agg(jsonb_build_array(x.kind,x.revision,x.status) order by x.kind),'[]'::jsonb) as versions
      from (select distinct on (kind) kind,revision,status from private.vantage_credit_document_corrections
        where request_id=r.id order by kind,revision desc) x
    ) c
    cross join lateral (
      select count(*) filter(where status='OPEN') as open_count,
        coalesce(jsonb_agg(jsonb_build_array(id,status) order by id),'[]'::jsonb) as versions
      from private.vantage_credit_external_incidents where request_id=r.id
    ) i
  ), totals as (
    select jsonb_build_object(
      'requests',count(*),'filed',count(*) filter(where filing is not null),
      'unreviewedFilings',count(*) filter(where filing is not null and quality_revision=0),
      'terminal',count(*) filter(where event_type in ('DISBURSED','PROVIDER_REJECTED')),
      'unmatchedTerminal',count(*) filter(where event_type in ('DISBURSED','PROVIDER_REJECTED') and review<>'MATCHED'),
      'reconciledDisbursements',count(*) filter(where event_type='DISBURSED' and review='MATCHED'),
      'openIncidents',coalesce(sum(open_count),0),'unresolvedCorrections',coalesce(sum(unresolved),0),
      'overdue',count(*) filter(where overdue)) as counts,
      coalesce(jsonb_agg(jsonb_build_array(id,status,extract(epoch from updated_at),version,sequence,filing,
        quality_revision,review_revision,review,corrections,incidents,overdue) order by id),'[]'::jsonb) as versions
    from cases
  )
  select jsonb_build_object('criteriaVersion',1,'asOf',now(),'counts',counts,
    'fingerprint',encode(sha256(convert_to(jsonb_build_array(1,counts,versions)::text,'UTF8')),'hex'),
    'eligible',(counts->>'reconciledDisbursements')::integer>=1 and (counts->>'unreviewedFilings')::integer=0
      and (counts->>'unmatchedTerminal')::integer=0 and (counts->>'openIncidents')::integer=0
      and (counts->>'unresolvedCorrections')::integer=0 and (counts->>'overdue')::integer=0)
  from totals
$$;
revoke all on function private.vantage_pilot_readiness_evidence() from public,anon,authenticated,service_role;

create function public.vantage_credit_pilot_readiness_server(p_actor_user_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare ev jsonb; latest public.admin_audit_log;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  ev:=private.vantage_pilot_readiness_evidence();
  select * into latest from public.admin_audit_log where target_table='vantage_pilot_readiness'
    and target_id='00000000-0000-4000-8000-000000000217' and action in ('vantage_pilot_accepted','vantage_pilot_withdrawn')
    order by (details->>'revision')::bigint desc limit 1;
  return ev||jsonb_build_object('acceptance',jsonb_build_object('id',latest.id,'recordedAt',latest.created_at,
    'revision',coalesce((latest.details->>'revision')::bigint,0),
    'state',case when latest.id is null then 'NONE' when latest.action='vantage_pilot_withdrawn' then 'WITHDRAWN'
      when (ev->>'eligible')::boolean and ev->>'fingerprint'=latest.details->>'fingerprint' then 'CURRENT' else 'STALE' end));
end $$;
revoke all on function public.vantage_credit_pilot_readiness_server(uuid) from public,anon,authenticated,service_role;
grant execute on function public.vantage_credit_pilot_readiness_server(uuid) to service_role;

-- Only an aggregate audit record is written. Acceptance is evidence as of a
-- snapshot, not a release switch, lending decision or authorization to send data.
create function public.vantage_credit_record_pilot_acceptance_server(
  p_actor_user_id uuid,p_expected_fingerprint text,p_expected_decision uuid,p_action text,
  p_checks jsonb,p_idempotency_key uuid,p_confirmed boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare snap jsonb; existing public.admin_audit_log; event_action text; next_revision bigint;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_confirmed is not true or p_idempotency_key is null or p_expected_fingerprint is null
    or p_expected_fingerprint !~ '^[0-9a-f]{64}$' or p_action is null or p_action not in ('ACCEPT','WITHDRAW')
    or (p_action='ACCEPT' and p_checks is distinct from '{"realPilotEvidence":true,"authorizedChannelAndConsent":true,"operationalOwnership":true,"contingencyReviewed":true}'::jsonb)
    or (p_action='WITHDRAW' and p_checks is distinct from '{}'::jsonb)
    then raise exception 'VANTAGE_PILOT_INVALID'; end if;
  event_action:=case when p_action='ACCEPT' then 'vantage_pilot_accepted' else 'vantage_pilot_withdrawn' end;
  perform pg_advisory_xact_lock(hashtextextended('vantage_pilot_readiness',0));
  select * into existing from public.admin_audit_log where id=p_idempotency_key;
  if found then
    if existing.target_table<>'vantage_pilot_readiness' or existing.target_id<>'00000000-0000-4000-8000-000000000217'
      or existing.admin_id<>p_actor_user_id or existing.action<>event_action
      or existing.details->>'fingerprint' is distinct from p_expected_fingerprint
      or existing.details->>'previousDecision' is distinct from p_expected_decision::text
      or existing.details->'checks' is distinct from p_checks then raise exception 'VANTAGE_PILOT_CONFLICT'; end if;
    return jsonb_build_object('replayed',true,'revision',(existing.details->>'revision')::bigint);
  end if;
  snap:=public.vantage_credit_pilot_readiness_server(p_actor_user_id);
  if snap->>'fingerprint' is distinct from p_expected_fingerprint
    or (snap->'acceptance'->>'id')::uuid is distinct from p_expected_decision then raise exception 'VANTAGE_PILOT_CONFLICT'; end if;
  if p_action='ACCEPT' and not (snap->>'eligible')::boolean then raise exception 'VANTAGE_PILOT_BLOCKED'; end if;
  if (p_action='ACCEPT' and snap->'acceptance'->>'state'='CURRENT')
    or (p_action='WITHDRAW' and snap->'acceptance'->>'state' not in ('CURRENT','STALE'))
    then raise exception 'VANTAGE_PILOT_CONFLICT'; end if;
  next_revision:=(snap->'acceptance'->>'revision')::bigint+1;
  insert into public.admin_audit_log(id,admin_id,action,target_table,target_id,details,created_at)
    values(p_idempotency_key,p_actor_user_id,event_action,'vantage_pilot_readiness','00000000-0000-4000-8000-000000000217',
      jsonb_build_object('criteriaVersion',1,'revision',next_revision,'previousDecision',p_expected_decision,
        'fingerprint',p_expected_fingerprint,'counts',snap->'counts','checks',p_checks),clock_timestamp());
  return jsonb_build_object('replayed',false,'revision',next_revision);
end $$;
revoke all on function public.vantage_credit_record_pilot_acceptance_server(uuid,text,uuid,text,jsonb,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.vantage_credit_record_pilot_acceptance_server(uuid,text,uuid,text,jsonb,uuid,boolean) to service_role;
