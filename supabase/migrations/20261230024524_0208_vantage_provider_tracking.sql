-- 0208: Manual reconciliation of external Vantage confirmations. No provider calls, credit decisions,
-- payments, wallet/ledger writes, or document transfers. The internal study remains a separate terminal state.
-- All events expire with their parent request under the existing one-year retention sweep.
create table public.vantage_credit_provider_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.vantage_credit_requests(id) on delete cascade,
  sequence integer not null check (sequence between 1 and 30),
  event_type text not null check (event_type in ('FILED','PROVIDER_APPROVED','PROVIDER_REJECTED','DISBURSED','VOID_LAST')),
  provider_reference text not null check (provider_reference ~ '^[A-Z0-9][A-Z0-9._/-]{2,79}$'),
  evidence_reference text not null check (evidence_reference ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{2,119}$'),
  occurred_on date not null,
  disbursed_amount_cop bigint check (disbursed_amount_cop between 1 and 150000000),
  voids_sequence integer,
  actor_user_id uuid not null,
  idempotency_key uuid not null,
  recorded_at timestamptz not null default now(),
  unique (request_id, sequence),
  unique (request_id, idempotency_key),
  unique (request_id, voids_sequence),
  check ((event_type = 'DISBURSED') = (disbursed_amount_cop is not null)),
  check ((event_type = 'VOID_LAST') = (voids_sequence is not null)),
  check (voids_sequence is null or voids_sequence < sequence)
);
create index vantage_provider_filing_ref_idx on public.vantage_credit_provider_events(provider_reference) where event_type = 'FILED';

alter table public.vantage_credit_provider_events enable row level security;
revoke all on table public.vantage_credit_provider_events from public, anon, authenticated, service_role;
grant select on public.vantage_credit_provider_events to service_role;

-- No application role can update/delete history. Corrections append an event voiding only the
-- latest effective entry. The request's existing guarded retention deletion cascades to these rows.
create function public.vantage_credit_record_provider_event_server(
  p_actor_user_id uuid, p_request_id uuid, p_event_type text, p_provider_reference text,
  p_evidence_reference text, p_occurred_on date, p_disbursed_amount_cop bigint,
  p_expected_version integer, p_idempotency_key uuid, p_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_request public.vantage_credit_requests;
  v_current public.vantage_credit_provider_events;
  v_existing public.vantage_credit_provider_events;
  v_new public.vantage_credit_provider_events;
  v_version integer;
  v_ref text := upper(btrim(p_provider_reference));
  v_evidence text := btrim(p_evidence_reference);
  v_today date := (now() at time zone 'America/Bogota')::date;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_confirmed is not true or p_idempotency_key is null or p_expected_version is null
    or p_event_type is null or p_event_type not in ('FILED','PROVIDER_APPROVED','PROVIDER_REJECTED','DISBURSED','VOID_LAST')
    or v_ref is null or v_ref !~ '^[A-Z0-9][A-Z0-9._/-]{2,79}$'
    or v_evidence is null or v_evidence !~ '^[A-Za-z0-9][A-Za-z0-9._/-]{2,119}$'
    or p_occurred_on is null or p_occurred_on > v_today
    or ((p_event_type = 'DISBURSED') is distinct from (p_disbursed_amount_cop is not null))
    or (p_disbursed_amount_cop is not null and p_disbursed_amount_cop not between 1 and 150000000)
  then raise exception 'VANTAGE_PROVIDER_INVALID'; end if;

  select * into v_request from public.vantage_credit_requests where id = p_request_id for update;
  if not found then raise exception 'VANTAGE_NOT_FOUND'; end if;
  if v_request.status <> 'APPROVED' or v_request.created_at < now() - interval '1 year' then
    raise exception 'VANTAGE_PROVIDER_STATE_INVALID';
  end if;

  -- A transport retry is safe even if another event has since been recorded.
  select * into v_existing from public.vantage_credit_provider_events
    where request_id = p_request_id and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.actor_user_id <> p_actor_user_id or v_existing.event_type <> p_event_type
      or v_existing.provider_reference <> v_ref or v_existing.evidence_reference <> v_evidence
      or v_existing.occurred_on <> p_occurred_on or v_existing.disbursed_amount_cop is distinct from p_disbursed_amount_cop
      or v_existing.sequence <> p_expected_version + 1 then raise exception 'VANTAGE_PROVIDER_CONFLICT'; end if;
    return jsonb_build_object('id', v_existing.id, 'replayed', true);
  end if;

  select coalesce(max(sequence), 0) into v_version from public.vantage_credit_provider_events where request_id = p_request_id;
  if v_version <> p_expected_version then raise exception 'VANTAGE_PROVIDER_CONFLICT'; end if;
  if v_version >= 30 then raise exception 'VANTAGE_PROVIDER_LIMIT'; end if;

  select e.* into v_current from public.vantage_credit_provider_events e
    where e.request_id = p_request_id and e.event_type <> 'VOID_LAST'
      and not exists (select 1 from public.vantage_credit_provider_events v
        where v.request_id = e.request_id and v.voids_sequence = e.sequence)
    order by e.sequence desc limit 1;

  if p_occurred_on < (v_request.created_at at time zone 'America/Bogota')::date
    or (v_current.id is not null and p_occurred_on < v_current.occurred_on)
  then raise exception 'VANTAGE_PROVIDER_INVALID'; end if;

  if p_event_type = 'FILED' then
    if v_current.id is not null then raise exception 'VANTAGE_PROVIDER_STATE_INVALID'; end if;
    -- One active external filing reference across requests, including concurrent operators.
    perform pg_advisory_xact_lock(hashtextextended('vantage_provider:' || v_ref, 0));
    if exists (select 1 from public.vantage_credit_provider_events e
      where e.event_type = 'FILED' and e.provider_reference = v_ref
        and not exists (select 1 from public.vantage_credit_provider_events v
          where v.request_id = e.request_id and v.voids_sequence = e.sequence))
    then raise exception 'VANTAGE_PROVIDER_CONFLICT'; end if;
  else
    if v_current.id is null or v_current.provider_reference <> v_ref then raise exception 'VANTAGE_PROVIDER_STATE_INVALID'; end if;
    if not ((p_event_type in ('PROVIDER_APPROVED','PROVIDER_REJECTED') and v_current.event_type = 'FILED')
       or (p_event_type = 'DISBURSED' and v_current.event_type = 'PROVIDER_APPROVED')
       or (p_event_type = 'VOID_LAST' and p_occurred_on = v_today))
    then raise exception 'VANTAGE_PROVIDER_STATE_INVALID'; end if;
  end if;
  insert into public.vantage_credit_provider_events(request_id, sequence, event_type, provider_reference,
    evidence_reference, occurred_on, disbursed_amount_cop, voids_sequence, actor_user_id, idempotency_key)
  values (p_request_id, v_version + 1, p_event_type, v_ref, v_evidence, p_occurred_on, p_disbursed_amount_cop,
    case when p_event_type = 'VOID_LAST' then v_current.sequence else null end, p_actor_user_id, p_idempotency_key)
  returning * into v_new;
  -- Keep audit metadata minimal: references and amount stay in the expiring event record.
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'vantage_provider_event_recorded', 'vantage_credit_provider_events', v_new.id,
    jsonb_build_object('event_type', p_event_type));
  return jsonb_build_object('id', v_new.id, 'replayed', false);
end $$;

revoke all on function public.vantage_credit_record_provider_event_server(uuid,uuid,text,text,text,date,bigint,integer,uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function public.vantage_credit_record_provider_event_server(uuid,uuid,text,text,text,date,bigint,integer,uuid,boolean) to service_role;
comment on table public.vantage_credit_provider_events is 'Manual attestations of Vantage confirmations, never payments or an API integration. Removed by existing parent retention.';
