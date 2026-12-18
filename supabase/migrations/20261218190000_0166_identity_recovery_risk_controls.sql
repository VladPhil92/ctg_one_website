-- Recovery requests never transfer identity bindings or grant account access.
create table private.identity_recovery_requests (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('lost_email','duplicate_identity','other')),
  status text not null default 'open' check (status in ('open','in_review','closed')),
  outcome text check (outcome in ('recovery_guidance','unable_to_verify','resolved_externally')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null
);
create unique index identity_recovery_one_active on private.identity_recovery_requests(user_id)
  where status in ('open','in_review');
create index identity_recovery_created on private.identity_recovery_requests(created_at desc);
create table private.identity_risk_events (
  id uuid primary key default extensions.gen_random_uuid(),
  subject_user_id uuid references auth.users(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  request_id uuid references private.identity_recovery_requests(id) on delete set null,
  event_type text not null check (event_type in ('recovery_requested','recovery_started','recovery_closed','duplicate_document','identity_match_review')),
  created_at timestamptz not null default now()
);
create index identity_risk_events_created on private.identity_risk_events(created_at desc);
alter table private.identity_recovery_requests enable row level security;
alter table private.identity_risk_events enable row level security;
revoke all on private.identity_recovery_requests, private.identity_risk_events from public,anon,authenticated,service_role;

create function public.request_identity_recovery_server(p_user uuid,p_reason text)
returns table(id uuid,status text,reason text,created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_user is null or p_reason is null or p_reason not in ('lost_email','duplicate_identity','other')
    or not exists(select 1 from auth.users u where u.id=p_user and u.email_confirmed_at is not null) then
    raise exception 'INVALID_REQUEST';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text, 821166));
  select r.id into v_id from private.identity_recovery_requests r
    where r.user_id=p_user and r.status in ('open','in_review');
  if v_id is null then
    if (select count(*) from private.identity_recovery_requests r
        where r.user_id=p_user and r.created_at > now()-interval '24 hours') >= 3 then
      raise exception 'RECOVERY_RATE_LIMIT';
    end if;
    insert into private.identity_recovery_requests(user_id,reason) values(p_user,p_reason) returning identity_recovery_requests.id into v_id;
    insert into private.identity_risk_events(subject_user_id,request_id,event_type)
      values(p_user,v_id,'recovery_requested');
  end if;
  return query select r.id,r.status,r.reason,r.created_at from private.identity_recovery_requests r where r.id=v_id;
end;
$$;

create function public.get_identity_recovery_server(p_user uuid)
returns table(id uuid,status text,reason text,created_at timestamptz,outcome text)
language sql security definer set search_path = '' as $$
  select r.id,r.status,r.reason,r.created_at,r.outcome from private.identity_recovery_requests r
    where r.user_id=p_user order by r.created_at desc limit 1;
$$;

create function private.assert_identity_reviewer(p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles p join public.investment_participant_profiles i on i.user_id=p.id
    where p.id=p_actor and p.role='admin' and i.investment_role in ('SUPER_ADMIN','FINANCE_ADMIN','AUDITOR')
  ) then raise exception 'REVIEWER_FORBIDDEN'; end if;
end;
$$;
revoke all on function private.assert_identity_reviewer(uuid) from public,anon,authenticated,service_role;

create function public.list_identity_recovery_server(p_actor uuid)
returns table(id uuid,user_id uuid,status text,reason text,created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_identity_reviewer(p_actor);
  return query select r.id,r.user_id,r.status,r.reason,r.created_at
    from private.identity_recovery_requests r where r.status <> 'closed'
    order by r.created_at asc limit 100;
end;
$$;

create function public.transition_identity_recovery_server(p_actor uuid,p_id uuid,p_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_status text;
begin
  perform private.assert_identity_reviewer(p_actor);
  select r.user_id,r.status into v_user,v_status from private.identity_recovery_requests r where r.id=p_id for update;
  if not found then raise exception 'REQUEST_NOT_FOUND'; end if;
  if p_action='start' and v_status='open' then
    update private.identity_recovery_requests set status='in_review',reviewed_by=p_actor,updated_at=now() where id=p_id;
    insert into private.identity_risk_events(subject_user_id,actor_user_id,request_id,event_type)
      values(v_user,p_actor,p_id,'recovery_started');
  elsif p_action in ('recovery_guidance','unable_to_verify','resolved_externally') and v_status='in_review' then
    update private.identity_recovery_requests set status='closed',outcome=p_action,reviewed_by=p_actor,updated_at=now() where id=p_id;
    insert into private.identity_risk_events(subject_user_id,actor_user_id,request_id,event_type)
      values(v_user,p_actor,p_id,'recovery_closed');
  else raise exception 'INVALID_TRANSITION'; end if;
end;
$$;

create function public.record_identity_risk_server(p_actor uuid,p_submission uuid,p_event text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  perform private.assert_identity_reviewer(p_actor);
  if p_event is null or p_event not in ('duplicate_document','identity_match_review') then raise exception 'INVALID_EVENT'; end if;
  select user_id into v_user from public.kyc_submissions where id=p_submission;
  if v_user is null then raise exception 'REQUEST_NOT_FOUND'; end if;
  insert into private.identity_risk_events(subject_user_id,actor_user_id,event_type) values(v_user,p_actor,p_event);
end;
$$;

create function public.identity_risk_summary_server(p_actor uuid)
returns table(event_type text,event_count bigint)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_identity_reviewer(p_actor);
  return query select e.event_type,count(*) from private.identity_risk_events e
    where e.created_at > now()-interval '7 days' group by e.event_type;
end;
$$;

revoke all on function public.request_identity_recovery_server(uuid,text),
  public.get_identity_recovery_server(uuid),public.list_identity_recovery_server(uuid),
  public.transition_identity_recovery_server(uuid,uuid,text),
  public.record_identity_risk_server(uuid,uuid,text),public.identity_risk_summary_server(uuid)
  from public,anon,authenticated;
grant execute on function public.request_identity_recovery_server(uuid,text),
  public.get_identity_recovery_server(uuid),public.list_identity_recovery_server(uuid),
  public.transition_identity_recovery_server(uuid,uuid,text),
  public.record_identity_risk_server(uuid,uuid,text),public.identity_risk_summary_server(uuid) to service_role;
