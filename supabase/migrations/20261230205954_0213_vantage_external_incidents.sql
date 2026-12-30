-- 0213: supervised operational incidents after a manually attested external filing.
-- No lender calls, document transfers, underwriting decisions or ledger activity.
create table private.vantage_credit_external_incidents (
  id uuid primary key,
  request_id uuid not null references public.vantage_credit_requests(id) on delete cascade,
  filing_sequence integer not null check (filing_sequence between 1 and 30),
  opened_provider_version integer not null check (opened_provider_version between 1 and 30),
  kind text not null check (kind in ('DOCUMENT_OBSERVATION','DATA_CLARIFICATION','PORTAL_ISSUE','FOLLOWUP')),
  opened_evidence text not null check (opened_evidence ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{2,79}$' and opened_evidence ~ '[A-Za-z]'),
  occurred_on date not null,
  opened_at timestamptz not null default now(),
  due_at timestamptz not null default now()+interval '72 hours',
  status text not null default 'OPEN' check (status in ('OPEN','RESOLVED','WITHDRAWN')),
  closed_provider_version integer check (closed_provider_version between 1 and 30),
  closed_evidence text check (closed_evidence ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{2,79}$' and closed_evidence ~ '[A-Za-z]'),
  closed_on date check (closed_on >= occurred_on),
  closed_at timestamptz,
  foreign key (request_id,filing_sequence) references public.vantage_credit_provider_events(request_id,sequence) on delete cascade,
  check ((status='OPEN' and closed_at is null and closed_on is null and closed_evidence is null and closed_provider_version is null)
    or (status<>'OPEN' and closed_at is not null and closed_on is not null and closed_evidence is not null and closed_provider_version is not null))
);
alter table private.vantage_credit_external_incidents enable row level security;
revoke all on table private.vantage_credit_external_incidents from public,anon,authenticated,service_role;
create index vantage_incidents_request_idx on private.vantage_credit_external_incidents(request_id,opened_at);
create unique index vantage_incidents_open_request_idx on private.vantage_credit_external_incidents(request_id) where status='OPEN';
create index vantage_incidents_open_due_idx on private.vantage_credit_external_incidents(due_at,id) where status='OPEN';

-- The effective filing is an actual recorded, non-voided FILED event. Never simulate one.
create function private.vantage_external_incident_filing(p_request_id uuid)
returns integer language sql stable set search_path='' as $$
  select e.sequence from public.vantage_credit_provider_events e
  where e.request_id=p_request_id and e.event_type='FILED'
    and not exists(select 1 from public.vantage_credit_provider_events v where v.request_id=e.request_id and v.voids_sequence=e.sequence)
  order by e.sequence desc limit 1
$$;
revoke all on function private.vantage_external_incident_filing(uuid) from public,anon,authenticated,service_role;

create function public.vantage_credit_record_incident_server(
  p_actor_user_id uuid,p_request_id uuid,p_incident_id uuid,p_action text,p_kind text,
  p_evidence text,p_occurred_on date,p_expected_version integer,p_confirmed boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r public.vantage_credit_requests; i private.vantage_credit_external_incidents;
  v_version integer; v_filing integer; v_current text; v_filed_on date;
  v_evidence text:=btrim(p_evidence);
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_confirmed is not true or p_incident_id is null or p_request_id is null
      or p_action is null or p_action not in ('OPEN','RESOLVED','WITHDRAWN')
      or (p_action='OPEN' and (p_kind is null or p_kind not in ('DOCUMENT_OBSERVATION','DATA_CLARIFICATION','PORTAL_ISSUE','FOLLOWUP')))
      or (p_action<>'OPEN' and p_kind is not null)
      or v_evidence is null or v_evidence !~ '^[A-Za-z0-9][A-Za-z0-9._/-]{2,79}$' or v_evidence !~ '[A-Za-z]'
      or p_expected_version is null or p_expected_version not between 1 and 30
      or p_occurred_on is null or p_occurred_on>(now() at time zone 'America/Bogota')::date
  then raise exception 'VANTAGE_INCIDENT_INVALID'; end if;
  select * into r from public.vantage_credit_requests where id=p_request_id for update;
  if not found then raise exception 'VANTAGE_NOT_FOUND'; end if;
  if r.status<>'APPROVED' or r.created_at < now()-interval '1 year' then raise exception 'VANTAGE_INCIDENT_CONFLICT'; end if;
  select * into i from private.vantage_credit_external_incidents where id=p_incident_id;
  if found then
    if i.request_id<>r.id then raise exception 'VANTAGE_INCIDENT_CONFLICT'; end if;
    if p_action='OPEN' then
      if i.kind=p_kind and i.opened_evidence=v_evidence and i.occurred_on=p_occurred_on and i.opened_provider_version=p_expected_version
      then return jsonb_build_object('id',i.id,'replayed',true); end if;
      raise exception 'VANTAGE_INCIDENT_CONFLICT';
    end if;
    if i.status=p_action and i.closed_evidence=v_evidence and i.closed_on=p_occurred_on and i.closed_provider_version=p_expected_version
    then return jsonb_build_object('id',i.id,'replayed',true); end if;
    if i.status<>'OPEN' then raise exception 'VANTAGE_INCIDENT_CONFLICT'; end if;
  elsif p_action<>'OPEN' then raise exception 'VANTAGE_NOT_FOUND';
  end if;
  select coalesce(max(sequence),0) into v_version from public.vantage_credit_provider_events where request_id=r.id;
  if v_version<>p_expected_version then raise exception 'VANTAGE_INCIDENT_CONFLICT'; end if;
  v_filing:=private.vantage_external_incident_filing(r.id);
  if p_action='OPEN' then
    select e.event_type into v_current from public.vantage_credit_provider_events e
      where e.request_id=r.id and e.event_type<>'VOID_LAST'
        and not exists(select 1 from public.vantage_credit_provider_events v where v.request_id=e.request_id and v.voids_sequence=e.sequence)
      order by e.sequence desc limit 1;
    if v_filing is null or v_current not in ('FILED','PROVIDER_APPROVED') then raise exception 'VANTAGE_INCIDENT_CONFLICT'; end if;
    select occurred_on into v_filed_on from public.vantage_credit_provider_events where request_id=r.id and sequence=v_filing;
    if p_occurred_on<v_filed_on then raise exception 'VANTAGE_INCIDENT_INVALID'; end if;
    if exists(select 1 from private.vantage_credit_external_incidents where request_id=r.id and status='OPEN')
      then raise exception 'VANTAGE_INCIDENT_CONFLICT'; end if;
    if (select count(*) from private.vantage_credit_external_incidents where request_id=r.id)>=10
      then raise exception 'VANTAGE_INCIDENT_LIMIT'; end if;
    insert into private.vantage_credit_external_incidents(id,request_id,filing_sequence,opened_provider_version,kind,opened_evidence,occurred_on)
      values(p_incident_id,r.id,v_filing,v_version,p_kind,v_evidence,p_occurred_on);
  else
    -- An annulled filing cannot be declared resolved; an operator may retire the local incident.
    if p_action='RESOLVED' and v_filing is distinct from i.filing_sequence then raise exception 'VANTAGE_INCIDENT_CONFLICT'; end if;
    if p_occurred_on<i.occurred_on then raise exception 'VANTAGE_INCIDENT_INVALID'; end if;
    update private.vantage_credit_external_incidents set status=p_action,closed_evidence=v_evidence,
      closed_on=p_occurred_on,closed_at=now(),closed_provider_version=v_version where id=i.id;
  end if;
  insert into public.admin_audit_log(admin_id,action,target_table,target_id,details)
    values(p_actor_user_id,'vantage_external_incident_recorded','vantage_credit_external_incidents',p_incident_id,jsonb_build_object('transition',p_action));
  return jsonb_build_object('id',p_incident_id,'replayed',false);
end $$;

-- Admin history limited to 20 request IDs, global pending list limited to 12.
-- Owners only learn that an active filing needs follow-up, with no codes or history.
create function public.vantage_credit_incidents_snapshot_server(p_requester_user_id uuid,p_request_ids uuid[],p_admin boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_rows jsonb; v_alerts jsonb; v_count integer; v_overdue integer;
begin
  if p_requester_user_id is null or p_admin is null or p_request_ids is null
      or cardinality(p_request_ids)>20 or array_position(p_request_ids,null) is not null
  then raise exception 'VANTAGE_INCIDENT_INVALID'; end if;
  if p_admin then
    perform public._pisao_assert_super_admin(p_requester_user_id);
    select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'requestId',i.request_id,'kind',i.kind,'status',i.status,
       'filingSequence',i.filing_sequence,'caseCurrent',coalesce(private.vantage_external_incident_filing(i.request_id)=i.filing_sequence,false),
       'evidence',i.opened_evidence,'occurredOn',i.occurred_on,'openedAt',i.opened_at,'dueAt',i.due_at,
       'closedEvidence',i.closed_evidence,'closedOn',i.closed_on,'closedAt',i.closed_at) order by i.opened_at desc,i.id),'[]'::jsonb)
      into v_rows from private.vantage_credit_external_incidents i join public.vantage_credit_requests r on r.id=i.request_id
      where r.id=any(p_request_ids) and r.created_at>=now()-interval '1 year';
    select count(*)::integer,count(*) filter(where i.due_at<now())::integer into v_count,v_overdue
      from private.vantage_credit_external_incidents i join public.vantage_credit_requests r on r.id=i.request_id
      where i.status='OPEN' and r.created_at>=now()-interval '1 year';
    select coalesce(jsonb_agg(jsonb_build_object('requestId',a.request_id,'dueAt',a.due_at,'overdue',a.due_at<now(),'caseCurrent',a.case_current)
      order by a.due_at,a.id),'[]'::jsonb) into v_alerts
      from (select i.id,i.request_id,i.due_at,coalesce(private.vantage_external_incident_filing(i.request_id)=i.filing_sequence,false) as case_current
        from private.vantage_credit_external_incidents i join public.vantage_credit_requests r on r.id=i.request_id
        where i.status='OPEN' and r.created_at>=now()-interval '1 year' order by i.due_at,i.id limit 12) a;
    return jsonb_build_object('incidents',v_rows,'pending',v_count,'overdue',v_overdue,'alerts',v_alerts);
  end if;
  select coalesce(jsonb_agg(r.id),'[]'::jsonb) into v_rows
  from public.vantage_credit_requests r
  where r.id=any(p_request_ids) and r.user_id=p_requester_user_id and r.created_at>=now()-interval '1 year'
    and exists(select 1 from private.vantage_credit_external_incidents i
      where i.request_id=r.id and i.status='OPEN' and private.vantage_external_incident_filing(r.id)=i.filing_sequence)
    and (select e.event_type from public.vantage_credit_provider_events e where e.request_id=r.id and e.event_type<>'VOID_LAST'
      and not exists(select 1 from public.vantage_credit_provider_events v where v.request_id=e.request_id and v.voids_sequence=e.sequence)
      order by e.sequence desc limit 1) in ('FILED','PROVIDER_APPROVED');
  return jsonb_build_object('pendingRequestIds',v_rows);
end $$;

revoke all on function public.vantage_credit_record_incident_server(uuid,uuid,uuid,text,text,text,date,integer,boolean),
  public.vantage_credit_incidents_snapshot_server(uuid,uuid[],boolean) from public,anon,authenticated,service_role;
grant execute on function public.vantage_credit_record_incident_server(uuid,uuid,uuid,text,text,text,date,integer,boolean),
  public.vantage_credit_incidents_snapshot_server(uuid,uuid[],boolean) to service_role;
