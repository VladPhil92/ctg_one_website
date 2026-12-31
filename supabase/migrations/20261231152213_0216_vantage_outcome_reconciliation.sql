-- 0216: human reconciliation of terminal external outcomes, not authorization
-- to finance, disburse, contact Vantage, or change any provider event.
-- Append-only versioned reviews are removed by the existing request retention cascade.
create table private.vantage_credit_outcome_reviews (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.vantage_credit_requests(id) on delete cascade,
  provider_version integer not null check (provider_version between 1 and 30),
  outcome_sequence integer not null check (outcome_sequence between 1 and provider_version),
  revision integer not null check (revision between 1 and 30),
  disposition text not null check (disposition in ('MATCHED','DISCREPANCY')),
  channel text not null check (channel in ('PORTAL','AUTHORIZED_MANUAL')),
  reason text check (reason in ('STATUS','REFERENCE','DATE','AMOUNT','EVIDENCE')),
  actor_user_id uuid not null,
  idempotency_key uuid not null,
  reviewed_at timestamptz not null default now(),
  unique (request_id,provider_version,revision),
  unique (request_id,idempotency_key),
  check ((disposition='MATCHED' and reason is null) or (disposition='DISCREPANCY' and reason is not null))
);
alter table private.vantage_credit_outcome_reviews enable row level security;
revoke all on table private.vantage_credit_outcome_reviews from public,anon,authenticated,service_role;

-- Only the latest effective terminal outcome is eligible. A later VOID or event
-- changes the history version even if it restores an earlier outcome.
create function public.vantage_credit_record_outcome_review_server(
  p_actor_user_id uuid,p_request_id uuid,p_expected_version integer,p_expected_sequence integer,
  p_expected_revision integer,p_disposition text,p_channel text,p_reason text,p_idempotency_key uuid,p_confirmed boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_request public.vantage_credit_requests; v_event public.vantage_credit_provider_events;
  v_version integer; v_revision integer; v_existing private.vantage_credit_outcome_reviews;
  v_review private.vantage_credit_outcome_reviews;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_confirmed is not true or p_request_id is null or p_idempotency_key is null
    or p_expected_version is null or p_expected_version not between 1 and 30
    or p_expected_sequence is null or p_expected_sequence not between 1 and p_expected_version
    or p_expected_revision is null or p_expected_revision not between 0 and 29
    or p_disposition is null or p_disposition not in ('MATCHED','DISCREPANCY')
    or p_channel is null or p_channel not in ('PORTAL','AUTHORIZED_MANUAL')
    or (p_disposition='MATCHED' and p_reason is not null)
    or (p_disposition='DISCREPANCY' and (p_reason is null or p_reason not in ('STATUS','REFERENCE','DATE','AMOUNT','EVIDENCE')))
    then raise exception 'VANTAGE_OUTCOME_INVALID'; end if;
  select * into v_request from public.vantage_credit_requests where id=p_request_id for update;
  if not found then raise exception 'VANTAGE_NOT_FOUND'; end if;
  if v_request.status<>'APPROVED' or v_request.created_at<now()-interval '1 year'
    then raise exception 'VANTAGE_OUTCOME_CONFLICT'; end if;
  select * into v_existing from private.vantage_credit_outcome_reviews where request_id=p_request_id and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.actor_user_id<>p_actor_user_id or v_existing.provider_version<>p_expected_version
      or v_existing.outcome_sequence<>p_expected_sequence or v_existing.revision<>p_expected_revision+1
      or v_existing.disposition<>p_disposition or v_existing.channel<>p_channel or v_existing.reason is distinct from p_reason
      then raise exception 'VANTAGE_OUTCOME_CONFLICT'; end if;
    return jsonb_build_object('replayed',true,'revision',v_existing.revision);
  end if;
  select coalesce(max(sequence),0) into v_version from public.vantage_credit_provider_events where request_id=p_request_id;
  select e.* into v_event from public.vantage_credit_provider_events e
    where e.request_id=p_request_id and e.event_type<>'VOID_LAST'
      and not exists(select 1 from public.vantage_credit_provider_events v where v.request_id=e.request_id and v.voids_sequence=e.sequence)
    order by e.sequence desc limit 1;
  if v_version<>p_expected_version or v_event.sequence is distinct from p_expected_sequence
    or v_event.event_type not in ('PROVIDER_REJECTED','DISBURSED')
    or (p_reason='AMOUNT' and v_event.event_type<>'DISBURSED')
    then raise exception 'VANTAGE_OUTCOME_CONFLICT'; end if;
  select coalesce(max(revision),0) into v_revision from private.vantage_credit_outcome_reviews
    where request_id=p_request_id and provider_version=v_version;
  if v_revision<>p_expected_revision then raise exception 'VANTAGE_OUTCOME_CONFLICT'; end if;
  insert into private.vantage_credit_outcome_reviews(request_id,provider_version,outcome_sequence,revision,disposition,channel,reason,actor_user_id,idempotency_key)
    values(p_request_id,v_version,v_event.sequence,v_revision+1,p_disposition,p_channel,p_reason,p_actor_user_id,p_idempotency_key)
    returning * into v_review;
  insert into public.admin_audit_log(admin_id,action,target_table,target_id,details)
    values(p_actor_user_id,'vantage_outcome_review_recorded','vantage_credit_outcome_reviews',v_review.id,
      jsonb_build_object('providerVersion',v_version,'revision',v_review.revision,'disposition',p_disposition,'channel',p_channel,'reason',p_reason));
  return jsonb_build_object('replayed',false,'revision',v_review.revision);
end $$;
revoke all on function public.vantage_credit_record_outcome_review_server(uuid,uuid,integer,integer,integer,text,text,text,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.vantage_credit_record_outcome_review_server(uuid,uuid,integer,integer,integer,text,text,text,uuid,boolean) to service_role;

-- Retained terminal cases only. Global totals are independent of page filters.
-- Bounded priorities contain request IDs and metadata, never provider references,
-- evidence, names, documents, or disbursed amounts. Rows outside the page are
-- represented only in the aggregate and the twelve oldest outstanding reviews.
create function public.vantage_credit_outcome_reviews_snapshot_server(p_actor_user_id uuid,p_request_ids uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_result jsonb;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_request_ids is null or cardinality(p_request_ids)>20 or array_position(p_request_ids,null) is not null
    then raise exception 'VANTAGE_OUTCOME_INVALID'; end if;
  with terminal as materialized (
    select r.id as request_id,e.sequence as outcome_sequence,e.event_type,e.recorded_at,
      (select max(h.sequence) from public.vantage_credit_provider_events h where h.request_id=r.id) as provider_version
    from public.vantage_credit_requests r
    join lateral (
      select h.sequence,h.event_type,h.recorded_at from public.vantage_credit_provider_events h
      where h.request_id=r.id and h.event_type<>'VOID_LAST' and not exists(
        select 1 from public.vantage_credit_provider_events v where v.request_id=h.request_id and v.voids_sequence=h.sequence)
      order by h.sequence desc limit 1
    ) e on e.event_type in ('PROVIDER_REJECTED','DISBURSED')
    where r.status='APPROVED' and r.created_at>=now()-interval '1 year'
  ), states as materialized (
    select t.*,coalesce(v.disposition,'PENDING') as state,coalesce(v.revision,0) as revision,
      v.channel,v.reason,v.reviewed_at,
      (v.id is null and exists(select 1 from private.vantage_credit_outcome_reviews prior where prior.request_id=t.request_id)) as superseded
    from terminal t left join lateral (
      select x.* from private.vantage_credit_outcome_reviews x
      where x.request_id=t.request_id and x.provider_version=t.provider_version and x.outcome_sequence=t.outcome_sequence
      order by x.revision desc limit 1
    ) v on true
  )
  select jsonb_build_object('asOf',now(),
    'terminal',count(*),'matched',count(*) filter(where state='MATCHED'),
    'discrepancies',count(*) filter(where state='DISCREPANCY'),'pending',count(*) filter(where state='PENDING'),
    'rows',coalesce((select jsonb_agg(jsonb_build_object('requestId',s.request_id,'providerVersion',s.provider_version,
      'outcomeSequence',s.outcome_sequence,'outcome',s.event_type,'state',s.state,'revision',s.revision,
      'channel',s.channel,'reason',s.reason,'reviewedAt',s.reviewed_at,'superseded',s.superseded))
      from states s where s.request_id=any(p_request_ids)),'[]'::jsonb),
    'priorities',coalesce((select jsonb_agg(jsonb_build_object('requestId',s.request_id,'state',s.state,'outcome',s.event_type,'recordedAt',s.recorded_at)
      order by (s.state='DISCREPANCY') desc,s.recorded_at,s.request_id)
      from (select * from states where state<>'MATCHED' order by (state='DISCREPANCY') desc,recorded_at,request_id limit 12) s),'[]'::jsonb))
    into v_result from states;
  return v_result;
end $$;
revoke all on function public.vantage_credit_outcome_reviews_snapshot_server(uuid,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.vantage_credit_outcome_reviews_snapshot_server(uuid,uuid[]) to service_role;
