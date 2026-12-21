-- F02B.8: isolated synthetic authorization decision engine, not a migration.
-- No HTTP/API exposure, real card references, live eligibility or provider keys.
\set ON_ERROR_STOP on
begin;
do $guard$
begin
  if current_setting('ctg.financial_test_target',true) is distinct from 'local-ephemeral-supabase'
    or current_database()<>'postgres' or to_regclass('ctg_financial_test.provider_authorizations') is null
    or to_regclass('ctg_financial_test.provider_statements') is null
  then raise exception 'FINANCIAL_TEST_TARGET_REQUIRED'; end if;
end $guard$;
create table ctg_financial_test.test_cards (
  card_ref text primary key check(card_ref ~ '^test-card-[a-z0-9_-]{1,64}$'),
  owner_id uuid not null references public.profiles(id),
  enabled boolean not null,
  eligible boolean not null, -- synthetic fixture eligibility, NOT live KYC
  max_authorization_cents bigint not null check(max_authorization_cents between 1 and 9007199254740991)
);
create table ctg_financial_test.authorization_decisions (
  authorization_ref text primary key check(authorization_ref ~ '^auth8-[a-z0-9_.:-]{1,74}$'),
  card_ref text not null check(card_ref ~ '^test-card-[a-z0-9_-]{1,64}$'),
  owner_id uuid references public.profiles(id),
  amount_cents bigint not null check(amount_cents between 1 and 9007199254740991),
  expires_at timestamptz not null,
  body_digest text not null check(body_digest ~ '^[0-9a-f]{64}$'),
  decision text not null check(decision in ('approved','declined')),
  reason text not null check(reason in ('approved','unknown_card','card_disabled','not_eligible','limit_exceeded','expired','account_unavailable','insufficient_funds')),
  hold_id uuid unique references ctg_financial_test.holds(id),
  decided_at timestamptz not null default clock_timestamp(),
  check ((decision='approved')=(hold_id is not null)),
  check ((decision='approved')=(reason='approved')),
  check (decision<>'approved' or owner_id is not null)
);
revoke all on ctg_financial_test.test_cards,ctg_financial_test.authorization_decisions from public,anon,authenticated,service_role;

-- Only the synthetic signature verifier in CI can supply this normalized input.
-- This function does not authenticate the issuer; no user ID is received.
create function ctg_financial_test.decide_test_authorization(p_ref text,p_card text,p_amount bigint,p_expiry timestamptz,p_digest text)
returns jsonb language plpgsql set search_path='' as $$
declare
  d ctg_financial_test.authorization_decisions%rowtype;
  c ctg_financial_test.test_cards%rowtype;
  w public.wallets%rowtype;
  h uuid; why text; owner uuid; n bigint;
begin
  if p_ref is null or p_ref !~ '^auth8-[a-z0-9_.:-]{1,74}$'
    or p_card is null or p_card !~ '^test-card-[a-z0-9_-]{1,64}$'
    or p_amount is null or p_amount not between 1 and 9007199254740991
    or p_expiry is null or not isfinite(p_expiry)
    or p_digest is null or p_digest !~ '^[0-9a-f]{64}$'
  then raise exception 'AUTH8_INVALID'; end if;
  -- Global reference serialization even across cards/owners. Colliding hash
  -- keys only serialize unrelated calls; exact identity is the decision PK.
  perform pg_advisory_xact_lock(hashtextextended('ctg-test-issuer:test-program-01:'||p_ref,0));
  select * into d from ctg_financial_test.authorization_decisions where authorization_ref=p_ref;
  if found then
    if (d.card_ref,d.amount_cents,d.expires_at,d.body_digest) is distinct from (p_card,p_amount,p_expiry,p_digest)
      then raise exception 'AUTH8_REPLAY_CONFLICT'; end if;
  else
    if p_expiry>clock_timestamp()+interval '5 minutes' then raise exception 'AUTH8_INVALID_EXPIRY'; end if;
    if exists(select 1 from ctg_financial_test.provider_authorizations where provider='ctg-test-issuer' and program='test-program-01' and authorization_ref=p_ref)
      then raise exception 'AUTH8_BINDING_CONFLICT'; end if;
    select * into c from ctg_financial_test.test_cards where card_ref=p_card for update;
    if not found then why:='unknown_card';
    else
      owner:=c.owner_id;
      if not c.enabled then why:='card_disabled';
      elsif not c.eligible then why:='not_eligible';
      elsif p_amount>c.max_authorization_cents then why:='limit_exceeded';
      elsif p_expiry<=clock_timestamp() then why:='expired';
      else
        -- The same row lock is used by existing trusted debits, reservation,
        -- and settlement, including different card references of one owner.
        select * into w from public.wallets where user_id=owner and currency='COP' for update;
        if not found then why:='account_unavailable';
        else
          n:=public._wallet_ledger_balance_cents(owner);
          if n<>w.balance_cents or n<0 then raise exception 'AUTH8_BALANCE_DRIFT'; end if;
          if not exists(select 1 from public.wallet_accounts_v2 where user_id=owner and account_kind='user_available' and currency='COP' and status='active')
            then why:='account_unavailable';
          elsif p_expiry<=clock_timestamp() then why:='expired';
          elsif n<p_amount then why:='insufficient_funds';
          else
            -- Reserve, submit, bind, and record the approved response in one
            -- transaction. Unexpected invariant faults propagate and roll back.
            h:=ctg_financial_test.reserve(owner,'card','auth8:'||p_ref,p_amount,p_expiry);
            perform ctg_financial_test.transition(owner,h,'submit');
            perform ctg_financial_test.bind_test_authorization(owner,h,p_ref);
            why:='approved';
          end if;
        end if;
      end if;
    end if;
    insert into ctg_financial_test.authorization_decisions(authorization_ref,card_ref,owner_id,amount_cents,expires_at,body_digest,decision,reason,hold_id)
    values(p_ref,p_card,owner,p_amount,p_expiry,p_digest,case when h is null then 'declined' else 'approved' end,why,h)
    returning * into d;
  end if;
  -- Never echo owner identity, card token, balance, or internal hold ID.
  return jsonb_build_object('authorizationRef',d.authorization_ref,'decision',d.decision,'reason',d.reason);
end $$;
revoke all on function ctg_financial_test.decide_test_authorization(text,text,bigint,timestamptz,text) from public,anon,authenticated,service_role;

create view ctg_financial_test.authorization_decision_consistency as
select d.authorization_ref,d.decision,
  case when d.decision='approved' then coalesce(a.hold_id=d.hold_id and h.owner_id=d.owner_id and h.rail='card'
    and h.amount_cents=d.amount_cents and h.expires_at=d.expires_at
    and exists(select 1 from ctg_financial_test.events e where e.hold_id=h.id and e.action='reserve')
    and exists(select 1 from ctg_financial_test.events e where e.hold_id=h.id and e.action='submit'),false)
  else a.hold_id is null and d.hold_id is null end as consistent
from ctg_financial_test.authorization_decisions d
left join ctg_financial_test.provider_authorizations a on a.provider='ctg-test-issuer' and a.program='test-program-01' and a.authorization_ref=d.authorization_ref
left join ctg_financial_test.holds h on h.id=d.hold_id;
revoke all on ctg_financial_test.authorization_decision_consistency from public,anon,authenticated,service_role;
commit;
