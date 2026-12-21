-- F02B.4 synthetic statement and bounded recovery; disposable CI ONLY.
\set ON_ERROR_STOP on
begin;
do $guard$
begin
  if current_setting('ctg.financial_test_target',true) is distinct from 'local-ephemeral-supabase'
      or current_database()<>'postgres' then raise exception 'FINANCIAL_TEST_TARGET_REQUIRED'; end if;
end $guard$;
create table ctg_financial_test.provider_statements(
  batch_id text primary key check(batch_id ~ '^[a-z0-9_.:-]{1,128}$'),
  body_digest text not null check(body_digest ~ '^[0-9a-f]{64}$'),
  scope_refs text[] not null check(cardinality(scope_refs) between 1 and 100),
  capture_cents numeric(24,0) not null check(capture_cents>=0),
  refund_cents numeric(24,0) not null check(refund_cents>=0),
  received_at timestamptz not null default clock_timestamp()
);
create table ctg_financial_test.provider_statement_lines(
  batch_id text not null references ctg_financial_test.provider_statements(batch_id),
  ordinal integer not null check(ordinal between 1 and 1000),
  evidence text not null check(evidence ~ '^[a-z0-9_.:-]{1,128}$'),
  authorization_ref text not null check(authorization_ref ~ '^[a-z0-9_.:-]{1,128}$'),
  kind text not null check(kind in ('capture','refund')),
  amount_cents bigint not null check(amount_cents between 1 and 9007199254740991),
  original_evidence text check(original_evidence ~ '^[a-z0-9_.:-]{1,128}$'),
  primary key(batch_id,evidence),unique(batch_id,ordinal),
  check((kind='refund')=(original_evidence is not null))
);
-- Trusted fixture caller only, after Ed25519 validation. Statements describe
-- cumulative cash events for explicit authorization cohorts; not time periods.
create function ctg_financial_test.accept_test_statement(p_batch text,p_digest text,p_scope text[],
  p_rows jsonb,p_capture numeric,p_refund numeric)
returns text language plpgsql set search_path='' as $$
declare existing ctg_financial_test.provider_statements%rowtype; inserted integer; saved jsonb;
begin
  if p_scope is null or cardinality(p_scope) not between 1 and 100
      or exists(select 1 from unnest(p_scope) x where x is null or x !~ '^[a-z0-9_.:-]{1,128}$')
      or (select count(distinct x) from unnest(p_scope) x)<>cardinality(p_scope)
      or p_rows is null or jsonb_typeof(p_rows)<>'array' then raise exception 'STATEMENT_INVALID_INPUT'; end if;
  if jsonb_array_length(p_rows)>1000 or p_capture is null or p_refund is null or p_capture<0 or p_refund<0
      or p_capture<>trunc(p_capture) or p_refund<>trunc(p_refund) then raise exception 'STATEMENT_INVALID_INPUT'; end if;
  insert into ctg_financial_test.provider_statements(batch_id,body_digest,scope_refs,capture_cents,refund_cents)
    values(p_batch,p_digest,p_scope,p_capture,p_refund) on conflict(batch_id) do nothing;
  get diagnostics inserted=row_count;
  select * into strict existing from ctg_financial_test.provider_statements where batch_id=p_batch for update;
  if inserted=0 then
    select coalesce(jsonb_agg(jsonb_build_object('eventId',evidence,'authorizationRef',authorization_ref,
      'kind',kind,'amountCents',amount_cents,'originalEventId',original_evidence) order by ordinal),'[]'::jsonb)
      into saved from ctg_financial_test.provider_statement_lines where batch_id=p_batch;
    if (existing.body_digest,existing.scope_refs,existing.capture_cents,existing.refund_cents,saved)
      is distinct from (p_digest,p_scope,p_capture,p_refund,p_rows) then raise exception 'STATEMENT_BATCH_CONFLICT'; end if;
    return 'replay';
  end if;
  insert into ctg_financial_test.provider_statement_lines(batch_id,ordinal,evidence,authorization_ref,kind,amount_cents,original_evidence)
    select p_batch,ord::integer,body->>'eventId',body->>'authorizationRef',body->>'kind',
      (body->>'amountCents')::bigint,body->>'originalEventId' from jsonb_array_elements(p_rows) with ordinality x(body,ord);
  select coalesce(jsonb_agg(jsonb_build_object('eventId',evidence,'authorizationRef',authorization_ref,
      'kind',kind,'amountCents',amount_cents,'originalEventId',original_evidence) order by ordinal),'[]'::jsonb)
      into saved from ctg_financial_test.provider_statement_lines where batch_id=p_batch;
  if saved is distinct from p_rows or exists(select 1 from ctg_financial_test.provider_statement_lines
      where batch_id=p_batch and not(authorization_ref=any(p_scope))) then raise exception 'STATEMENT_LINE_INVALID'; end if;
  if p_capture<>(select coalesce(sum(amount_cents),0) from ctg_financial_test.provider_statement_lines where batch_id=p_batch and kind='capture')
   or p_refund<>(select coalesce(sum(amount_cents),0) from ctg_financial_test.provider_statement_lines where batch_id=p_batch and kind='refund')
    then raise exception 'STATEMENT_TOTAL_MISMATCH'; end if;
  return 'accepted';
end $$;

-- Live comparison, not an immutable time-period close. A batch does not post
-- money. Releases and dispute notices are not external cash settlement rows.
create view ctg_financial_test.statement_reconciliation as
select l.batch_id,l.evidence,l.authorization_ref,l.kind,l.amount_cents as statement_cents,
  i.amount_cents as receipt_cents,
  case when i.evidence is null then 'statement_only'
    when (i.authorization_ref,i.kind,i.amount_cents,i.original_evidence)
      is distinct from (l.authorization_ref,l.kind,l.amount_cents,l.original_evidence) then 'detail_mismatch'
    when r.reconciliation_state='matched' then 'matched'
    when r.reconciliation_state='pending' then 'receipt_pending'
    when r.reconciliation_state='review' then 'receipt_review'
    else 'ledger_drift' end as reconciliation_state
from ctg_financial_test.provider_statement_lines l
left join ctg_financial_test.provider_inbox i on i.provider='ctg-test-issuer' and i.program='test-program-01' and i.evidence=l.evidence
left join ctg_financial_test.provider_reconciliation r on (r.provider,r.program,r.evidence)=(i.provider,i.program,i.evidence)
union all
select b.batch_id,i.evidence,i.authorization_ref,i.kind,null::bigint,i.amount_cents,
  case when r.reconciliation_state='matched' then 'ledger_only'
    when r.reconciliation_state='pending' then 'unlisted_pending'
    when r.reconciliation_state='review' then 'unlisted_review' else 'ledger_drift' end
from ctg_financial_test.provider_statements b
join ctg_financial_test.provider_inbox i on i.provider='ctg-test-issuer' and i.program='test-program-01'
  and i.authorization_ref=any(b.scope_refs) and i.kind in ('capture','refund')
left join ctg_financial_test.provider_reconciliation r on (r.provider,r.program,r.evidence)=(i.provider,i.program,i.evidence)
where not exists(select 1 from ctg_financial_test.provider_statement_lines l where l.batch_id=b.batch_id and l.evidence=i.evidence)
union all
select b.batch_id,ev.evidence,a.authorization_ref,case ev.action when 'partial_capture' then 'capture' else 'refund' end,
  null::bigint,ev.amount_cents,'orphan_ledger'
from ctg_financial_test.provider_statements b
join ctg_financial_test.provider_authorizations a on a.provider='ctg-test-issuer' and a.program='test-program-01' and a.authorization_ref=any(b.scope_refs)
join ctg_financial_test.events ev on ev.hold_id=a.hold_id and (ev.provider,ev.program)=(a.provider,a.program)
  and ev.action in ('partial_capture','refund')
where not exists(select 1 from ctg_financial_test.provider_inbox i where (i.provider,i.program,i.evidence)=(ev.provider,ev.program,ev.evidence));

create view ctg_financial_test.statement_scope_status as
select b.batch_id,s.ref as authorization_ref,case when h.id is null then 'scope_unbound'
  when h.state not in ('captured','partially_captured_closed','cancelled','expired') then 'scope_open'
  else 'scope_closed' end as scope_state
from ctg_financial_test.provider_statements b cross join lateral unnest(b.scope_refs) s(ref)
left join ctg_financial_test.provider_authorizations a on a.provider='ctg-test-issuer' and a.program='test-program-01'
  and a.authorization_ref=s.ref left join ctg_financial_test.holds h on h.id=a.hold_id;

-- One receipt per transaction, SKIP LOCKED across workers, capped retries.
-- No scheduling/production role. Unknown invariant failures propagate atomically.
alter table ctg_financial_test.provider_inbox
  add column retry_attempts integer not null default 0 check(retry_attempts between 0 and 3),
  add column next_retry_at timestamptz not null default clock_timestamp();
create function ctg_financial_test.retry_one_test_event()
returns text language plpgsql set search_path='' as $$
declare e ctg_financial_test.provider_inbox%rowtype; outcome text;
begin
  select * into e from ctg_financial_test.provider_inbox where provider='ctg-test-issuer' and program='test-program-01'
    and status='pending' and retry_attempts<3 and next_retry_at<=clock_timestamp()
    order by received_at,evidence limit 1 for update skip locked;
  if not found then return 'idle'; end if;
  outcome:=ctg_financial_test.process_test_event(e.evidence);
  update ctg_financial_test.provider_inbox set retry_attempts=e.retry_attempts+1,
    next_retry_at=clock_timestamp()+make_interval(secs=>60*(1<<e.retry_attempts))
    where provider=e.provider and program=e.program and evidence=e.evidence;
  return e.evidence||':'||outcome;
end $$;
create view ctg_financial_test.provider_attention as
select evidence,authorization_ref,status,reason,retry_attempts,
  case when status='review' then 'manual_review'
    when status='pending' and retry_attempts>=3 then 'retry_exhausted'
    when status='pending' and received_at<clock_timestamp()-interval '5 minutes' then 'pending_overdue'
    else 'ledger_drift' end as attention
from ctg_financial_test.provider_inbox i
where status='review' or (status='pending' and (retry_attempts>=3 or received_at<clock_timestamp()-interval '5 minutes'))
  or exists(select 1 from ctg_financial_test.provider_reconciliation r
      where (r.provider,r.program,r.evidence)=(i.provider,i.program,i.evidence) and r.reconciliation_state='drift');
revoke all on all tables in schema ctg_financial_test from public,anon,authenticated,service_role;
revoke all on all functions in schema ctg_financial_test from public,anon,authenticated,service_role;
commit;
