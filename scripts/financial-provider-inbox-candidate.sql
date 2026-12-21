-- F02B.3: synthetic provider inbox; isolated DB only, not a deployed migration.
\set ON_ERROR_STOP on
begin;
do $guard$
begin
  if current_setting('ctg.financial_test_target',true) is distinct from 'local-ephemeral-supabase'
      or current_database()<>'postgres' then raise exception 'FINANCIAL_TEST_TARGET_REQUIRED'; end if;
end $guard$;
create table ctg_financial_test.provider_authorizations (
  provider text not null check(provider='ctg-test-issuer'),
  program text not null check(program='test-program-01'),
  authorization_ref text not null check(authorization_ref ~ '^[a-z0-9_.:-]{1,128}$'),
  hold_id uuid not null unique references ctg_financial_test.holds(id),
  primary key(provider,program,authorization_ref)
);
create table ctg_financial_test.provider_inbox (
  provider text not null check(provider='ctg-test-issuer'),
  program text not null check(program='test-program-01'),
  evidence text not null check(evidence ~ '^[a-z0-9_.:-]{1,128}$'),
  authorization_ref text not null check(authorization_ref ~ '^[a-z0-9_.:-]{1,128}$'),
  kind text not null check(kind in ('capture','release','refund','dispute')),
  amount_cents bigint not null check(amount_cents between 1 and 9007199254740991),
  original_evidence text check(original_evidence ~ '^[a-z0-9_.:-]{1,128}$'),
  body_digest text not null check(body_digest ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending' check(status in ('pending','applied','review')),
  reason text,
  settlement_event_id uuid unique references ctg_financial_test.events(event_id),
  received_at timestamptz not null default clock_timestamp(),
  primary key(provider,program,evidence),
  check ((kind in ('refund','dispute')) = (original_evidence is not null)),
  check ((status='applied') = (settlement_event_id is not null)),
  check (kind<>'dispute' or status<>'applied'),
  check (status<>'review' or reason is not null)
);

-- Trusted internal binding, never chosen by a received webhook.
create function ctg_financial_test.bind_test_authorization(p_owner uuid,p_hold uuid,p_ref text)
returns void language plpgsql set search_path='' as $$
begin
  if p_ref is null or p_ref !~ '^[a-z0-9_.:-]{1,128}$' then raise exception 'AUTHORIZATION_INVALID'; end if;
  perform 1 from public.wallets where user_id=p_owner and currency='COP' for update;
  if not found then raise exception 'HOLD_WALLET_MISSING'; end if;
  perform 1 from ctg_financial_test.holds where id=p_hold and owner_id=p_owner and rail='card'
    and state='submitted' and not advanced_settlement for update;
  if not found then raise exception 'AUTHORIZATION_HOLD_INVALID'; end if;
  insert into ctg_financial_test.provider_authorizations(provider,program,authorization_ref,hold_id)
    values('ctg-test-issuer','test-program-01',p_ref,p_hold);
end $$;

-- Called by the isolated harness ONLY after HMAC verification. SQL does not
-- verify signatures and never receives the secret or raw body. No API grants.
create function ctg_financial_test.accept_test_event(p_evidence text,p_ref text,p_kind text,
    p_amount bigint,p_original text,p_digest text)
returns text language plpgsql set search_path='' as $$
declare e ctg_financial_test.provider_inbox%rowtype;
begin
  insert into ctg_financial_test.provider_inbox(provider,program,evidence,authorization_ref,kind,amount_cents,original_evidence,body_digest)
    values('ctg-test-issuer','test-program-01',p_evidence,p_ref,p_kind,p_amount,p_original,p_digest)
    on conflict(provider,program,evidence) do nothing;
  select * into strict e from ctg_financial_test.provider_inbox where provider='ctg-test-issuer'
    and program='test-program-01' and evidence=p_evidence for update;
  if (e.authorization_ref,e.kind,e.amount_cents,e.original_evidence,e.body_digest)
      is distinct from (p_ref,p_kind,p_amount,p_original,p_digest) then
    raise exception 'PROVIDER_EVENT_CONFLICT';
  end if;
  return e.status;
end $$;

create function ctg_financial_test.process_test_event(p_evidence text)
returns text language plpgsql set search_path='' as $$
declare e ctg_financial_test.provider_inbox%rowtype; h ctg_financial_test.holds%rowtype;
  orig ctg_financial_test.provider_inbox%rowtype; original_id uuid; applied_id uuid;
  action_name text; msg text; review_reason text;
begin
  select * into e from ctg_financial_test.provider_inbox where provider='ctg-test-issuer'
    and program='test-program-01' and evidence=p_evidence for update;
  if not found then raise exception 'PROVIDER_EVENT_MISSING'; end if;
  if e.status<>'pending' then return e.status; end if;
  select hh.* into h from ctg_financial_test.provider_authorizations a
    join ctg_financial_test.holds hh on hh.id=a.hold_id
    where a.provider=e.provider and a.program=e.program and a.authorization_ref=e.authorization_ref;
  if not found then
    update ctg_financial_test.provider_inbox set reason='authorization_unknown'
      where provider=e.provider and program=e.program and evidence=e.evidence;
    return 'pending';
  end if;
  if e.kind in ('refund','dispute') then
    select * into orig from ctg_financial_test.provider_inbox where provider=e.provider
      and program=e.program and evidence=e.original_evidence;
    if not found then
      update ctg_financial_test.provider_inbox set reason='original_pending'
        where provider=e.provider and program=e.program and evidence=e.evidence;
      return 'pending';
    end if;
    if orig.kind<>'capture' or orig.authorization_ref<>e.authorization_ref then
      review_reason:='original_scope_conflict';
    elsif orig.status='review' then
      review_reason:='original_in_review';
    elsif orig.status<>'applied' then
      update ctg_financial_test.provider_inbox set reason='original_pending'
        where provider=e.provider and program=e.program and evidence=e.evidence;
      return 'pending';
    else original_id:=orig.settlement_event_id; end if;
  end if;
  if e.kind='dispute' and review_reason is null then review_reason:='dispute_manual_review'; end if;
  if review_reason is null then
    action_name:=case e.kind when 'capture' then 'partial_capture' when 'release' then 'remainder_release' else 'refund' end;
    begin
      applied_id:=ctg_financial_test.settle_card(h.owner_id,h.id,action_name,e.amount_cents,e.provider,e.program,e.evidence,original_id);
    exception when raise_exception then
      get stacked diagnostics msg=message_text;
      -- Known ordering issues are retryable. Unknown DB or invariant faults
      -- propagate and leave the receipt pending; never mask them as success.
      if msg='SETTLEMENT_REFUND_NOT_CLOSED' and e.kind='refund' then
        update ctg_financial_test.provider_inbox set reason='authorization_not_closed'
          where provider=e.provider and program=e.program and evidence=e.evidence;
        return 'pending';
      elsif msg in ('SETTLEMENT_HOLD_NOT_SUBMITTED','SETTLEMENT_EXCEEDS_REMAINING',
          'SETTLEMENT_RELEASE_MUST_CLOSE','SETTLEMENT_REFUND_EXCEEDS_CAPTURE',
          'SETTLEMENT_EVENT_CONFLICT','SETTLEMENT_PROGRAM_CONFLICT','SETTLEMENT_ORIGINAL_MISSING') then
        review_reason:=msg;
      else raise; end if;
    end;
  end if;
  if review_reason is not null then
    update ctg_financial_test.provider_inbox set status='review',reason=review_reason
      where provider=e.provider and program=e.program and evidence=e.evidence;
    return 'review';
  end if;
  update ctg_financial_test.provider_inbox set status='applied',reason=null,settlement_event_id=applied_id
    where provider=e.provider and program=e.program and evidence=e.evidence;
  return 'applied';
end $$;

-- Read-only synthetic reconciliation: events with no matching posting are
-- visible and never counted as settled. No provider statement is implied.
create view ctg_financial_test.provider_reconciliation as
select i.provider,i.program,i.evidence,i.kind,i.amount_cents,
  case when i.status<>'applied' then i.status
    when a.hold_id is not null and ev.hold_id=a.hold_id and ev.provider=i.provider and ev.program=i.program
      and ev.evidence=i.evidence and ev.amount_cents=i.amount_cents
      and ev.action=case i.kind when 'capture' then 'partial_capture' when 'release' then 'remainder_release' else 'refund' end
      and (i.kind<>'refund' or exists(select 1 from ctg_financial_test.provider_inbox src
        where src.provider=i.provider and src.program=i.program and src.evidence=i.original_evidence
          and src.authorization_ref=i.authorization_ref and src.kind='capture' and src.status='applied'
          and src.settlement_event_id=ev.original_event_id))
      and j.id is not null and j.status='posted' and j.currency='COP' and j.subject_user_id=h.owner_id
      and j.metadata->>'authoritative'='true'
      and (select count(*) from public.wallet_journal_postings_v2 p where p.entry_id=j.id)=2
      and (select sum(p.amount_cents) from public.wallet_journal_postings_v2 p where p.entry_id=j.id)=0
      and (select max(p.amount_cents) from public.wallet_journal_postings_v2 p where p.entry_id=j.id)=i.amount_cents
      and exists(select 1 from public.wallet_journal_postings_v2 p
        join public.wallet_accounts_v2 ac on ac.id=p.account_id
        where p.entry_id=j.id and p.amount_cents=-i.amount_cents
          and ((i.kind in ('capture','release') and ac.id=h.pending_account)
             or (i.kind='refund' and ac.user_id is null and ac.account_code='COP_TEST_HOLD_CLEARING')))
      and exists(select 1 from public.wallet_journal_postings_v2 p
        join public.wallet_accounts_v2 ac on ac.id=p.account_id
        where p.entry_id=j.id and p.amount_cents=i.amount_cents
          and ((i.kind in ('release','refund') and ac.id=h.available_account)
             or (i.kind='capture' and ac.user_id is null and ac.account_code='COP_TEST_HOLD_CLEARING')))
      then 'matched' else 'drift' end as reconciliation_state
from ctg_financial_test.provider_inbox i
left join ctg_financial_test.provider_authorizations a on (a.provider,a.program,a.authorization_ref)=(i.provider,i.program,i.authorization_ref)
left join ctg_financial_test.holds h on h.id=a.hold_id
left join ctg_financial_test.events ev on ev.event_id=i.settlement_event_id
left join public.wallet_journal_entries_v2 j on j.id=ev.journal_id;

revoke all on all tables in schema ctg_financial_test from public,anon,authenticated,service_role;
revoke all on all functions in schema ctg_financial_test from public,anon,authenticated,service_role;
commit;
