-- Optional provider bridge. Results are advisory and never approve identity.
create table private.kyc_provider_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  state text not null default 'pending' check (state in ('pending','review','failed')),
  consent_version text not null check (consent_version = 'provider-v1'),
  consent_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  event_id uuid unique,
  document_kind text check (document_kind in ('CO_CC','PASSPORT')),
  result text check (result in ('verified','review','failed')),
  authenticity boolean,
  liveness boolean,
  holder_match boolean,
  received_at timestamptz,
  created_at timestamptz not null default now()
);
alter table private.kyc_provider_sessions enable row level security;
revoke all on private.kyc_provider_sessions from public, anon, authenticated, service_role;
create index kyc_provider_sessions_user_created on private.kyc_provider_sessions(user_id, created_at desc);

create function public.reserve_kyc_provider_server(p_user uuid, p_consent boolean)
returns table(session_id uuid) language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_consent is distinct from true then raise exception 'CONSENT_REQUIRED'; end if;
  if not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null) then
    raise exception 'ACCOUNT_REQUIRED';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text, 1720));
  if (select count(*) from private.kyc_provider_sessions where user_id=p_user and created_at > now()-interval '24 hours') >= 3 then
    raise exception 'PROVIDER_RATE_LIMIT';
  end if;
  if exists(select 1 from private.kyc_provider_sessions where user_id=p_user and state='pending' and expires_at>now()) then
    raise exception 'PROVIDER_PENDING';
  end if;
  insert into private.kyc_provider_sessions(user_id,consent_version) values(p_user,'provider-v1') returning id into v_id;
  return query select v_id;
end $$;

create function public.finish_kyc_provider_server(p_session uuid, p_event uuid, p_result text,
 p_kind text, p_authenticity boolean, p_liveness boolean, p_holder_match boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare s private.kyc_provider_sessions%rowtype;
begin
  select * into s from private.kyc_provider_sessions where id=p_session for update;
  if not found then raise exception 'UNKNOWN_SESSION'; end if;
  if p_event is null or p_result is null or p_result not in ('verified','review','failed')
     or p_kind is null or p_kind not in ('CO_CC','PASSPORT')
     or p_authenticity is null or p_liveness is null or p_holder_match is null then
    raise exception 'INVALID_RESULT';
  end if;
  if s.event_id=p_event and s.result=p_result and s.document_kind=p_kind
    and s.authenticity=p_authenticity and s.liveness=p_liveness and s.holder_match=p_holder_match then return; end if;
  if s.state <> 'pending' or s.expires_at <= now() then raise exception 'SESSION_CLOSED'; end if;
  if p_result='verified' and not (p_authenticity and p_liveness and p_holder_match) then
    raise exception 'INVALID_RESULT';
  end if;
  update private.kyc_provider_sessions set event_id=p_event, result=p_result, document_kind=p_kind,
    authenticity=p_authenticity, liveness=p_liveness, holder_match=p_holder_match,
    state=case when p_result='failed' then 'failed' else 'review' end, received_at=now() where id=p_session;
end $$;

create function public.fail_kyc_provider_server(p_session uuid, p_user uuid)
returns void language sql security definer set search_path = '' as $$
  update private.kyc_provider_sessions set state='failed'
  where id=p_session and user_id=p_user and state='pending';
$$;

create function public.get_kyc_provider_server(p_user uuid)
returns table(session_id uuid, state text, expires_at timestamptz)
language sql security definer set search_path = '' as $$
  select id, case when state='pending' and expires_at<=now() then 'expired' else state end, expires_at
  from private.kyc_provider_sessions where user_id=p_user order by created_at desc limit 1;
$$;

create function public.list_kyc_provider_reviews_server(p_actor uuid, p_offset integer)
returns table(session_id uuid, user_id uuid, state text, result text, document_kind text,
 authenticity boolean, liveness boolean, holder_match boolean, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_identity_reviewer(p_actor);
  return query select s.id,s.user_id,s.state,s.result,s.document_kind,s.authenticity,s.liveness,s.holder_match,s.created_at
   from private.kyc_provider_sessions s where s.state='review' order by s.created_at desc, s.id desc limit 100 offset greatest(coalesce(p_offset, 0), 0);
end $$;

revoke all on function public.reserve_kyc_provider_server(uuid,boolean),
 public.finish_kyc_provider_server(uuid,uuid,text,text,boolean,boolean,boolean),
 public.fail_kyc_provider_server(uuid,uuid), public.get_kyc_provider_server(uuid),
 public.list_kyc_provider_reviews_server(uuid,integer) from public, anon, authenticated;
grant execute on function public.reserve_kyc_provider_server(uuid,boolean),
 public.finish_kyc_provider_server(uuid,uuid,text,text,boolean,boolean,boolean),
 public.fail_kyc_provider_server(uuid,uuid), public.get_kyc_provider_server(uuid),
 public.list_kyc_provider_reviews_server(uuid,integer) to service_role;

