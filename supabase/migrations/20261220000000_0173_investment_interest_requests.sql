-- 0173: investment interest requests (non-binding pipeline).
--
-- Replaces the mailto-only inquiry flow of the user dashboard modalities
-- (acciones, franquicias, financiamiento privado) with a recorded, auditable
-- request. A request is an expression of interest only: it never moves money,
-- never reserves inventory or equity, never creates a contract and never
-- changes any ledger. Offer prices and amounts are validated and computed by
-- the server from the repository catalogs; the database re-checks ranges and
-- shape, enforces ownership, idempotency, open-request limits and the status
-- machine, and keeps an append-only event history.
--
-- All access is server-side (service_role). Browsers never read or write these
-- tables directly, so the internal note can never leak to a client.

create table public.investment_interest_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  modality text not null check (modality in ('acciones', 'franquicias', 'financiamiento')),
  offering_key text not null check (offering_key ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  offering_label text not null check (char_length(btrim(offering_label)) between 1 and 160),
  share_tenths integer check (share_tenths between 1 and 1000),
  quoted_amount_cop bigint check (quoted_amount_cop > 0 and quoted_amount_cop <= 9000000000000),
  term_months integer check (term_months in (12, 24, 36)),
  message text check (message is null or char_length(message) <= 500),
  status text not null default 'SUBMITTED'
    check (status in ('SUBMITTED', 'IN_REVIEW', 'CONTACTED', 'CLOSED_FORMALIZED', 'CLOSED_DECLINED', 'WITHDRAWN')),
  user_note text check (user_note is null or char_length(user_note) <= 500),
  internal_note text check (internal_note is null or char_length(internal_note) <= 1000),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status_changed_at timestamptz not null default now(),
  status_changed_by uuid references auth.users(id) on delete set null,
  unique (user_id, idempotency_key),
  check (
    (modality = 'acciones' and share_tenths is not null and quoted_amount_cop is not null and term_months is null)
    or (modality = 'franquicias' and share_tenths is null and quoted_amount_cop is null and term_months is null)
    or (modality = 'financiamiento' and share_tenths is null and quoted_amount_cop is not null and term_months is not null)
  )
);

-- At most one open request per user and offering; re-submitting returns it.
create unique index investment_interest_requests_one_open_per_offering
  on public.investment_interest_requests (user_id, offering_key)
  where status in ('SUBMITTED', 'IN_REVIEW', 'CONTACTED');
create index investment_interest_requests_user_idx
  on public.investment_interest_requests (user_id, created_at desc);
create index investment_interest_requests_queue_idx
  on public.investment_interest_requests (status, created_at desc);

create table public.investment_interest_request_events (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.investment_interest_requests(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_kind text not null check (actor_kind in ('USER', 'ADMIN')),
  from_status text,
  to_status text not null,
  note text check (note is null or char_length(note) <= 1000),
  visible_to_user boolean not null default false,
  created_at timestamptz not null default now()
);
create index investment_interest_request_events_request_idx
  on public.investment_interest_request_events (request_id, created_at);

create function public.investment_interest_events_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'INVESTMENT_INTEREST_EVENTS_APPEND_ONLY';
end $$;
-- Deletes happen only through ON DELETE CASCADE when the user or request is removed;
-- no role holds DELETE privilege on the table.
create trigger investment_interest_events_no_update
  before update on public.investment_interest_request_events
  for each row execute function public.investment_interest_events_append_only();

alter table public.investment_interest_requests enable row level security;
alter table public.investment_interest_request_events enable row level security;
revoke all on public.investment_interest_requests from public, anon, authenticated, service_role;
revoke all on public.investment_interest_request_events from public, anon, authenticated, service_role;
grant select on public.investment_interest_requests to service_role;
grant select on public.investment_interest_request_events to service_role;

comment on table public.investment_interest_requests is
  'Non-binding expressions of interest. No funds, reservation, contract or entitlement.';

-- Status machine: open states can move forward or close; terminal states are final.
create function public.investment_interest_transition_allowed(p_from text, p_to text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_from
    when 'SUBMITTED' then p_to in ('IN_REVIEW', 'CONTACTED', 'CLOSED_DECLINED', 'WITHDRAWN')
    when 'IN_REVIEW' then p_to in ('CONTACTED', 'CLOSED_FORMALIZED', 'CLOSED_DECLINED', 'WITHDRAWN')
    when 'CONTACTED' then p_to in ('IN_REVIEW', 'CLOSED_FORMALIZED', 'CLOSED_DECLINED', 'WITHDRAWN')
    else false
  end;
$$;

create function public.submit_investment_interest_request_server(
  p_user_id uuid,
  p_modality text,
  p_offering_key text,
  p_offering_label text,
  p_share_tenths integer,
  p_quoted_amount_cop bigint,
  p_term_months integer,
  p_message text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.investment_interest_requests;
  v_row public.investment_interest_requests;
  v_open integer;
  v_recent integer;
begin
  if p_user_id is null or not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'INTEREST_USER_REQUIRED';
  end if;
  if p_idempotency_key is null or char_length(p_idempotency_key) not between 8 and 100 then
    raise exception 'INTEREST_IDEMPOTENCY_REQUIRED';
  end if;

  -- Serialise per user so limits and duplicate detection are race-free.
  perform pg_advisory_xact_lock(hashtextextended('investment_interest:' || p_user_id::text, 0));

  select * into v_existing from public.investment_interest_requests
  where user_id = p_user_id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('id', v_existing.id, 'status', v_existing.status, 'replayed', true, 'duplicate', false);
  end if;

  select * into v_existing from public.investment_interest_requests
  where user_id = p_user_id and offering_key = p_offering_key
    and status in ('SUBMITTED', 'IN_REVIEW', 'CONTACTED');
  if found then
    return jsonb_build_object('id', v_existing.id, 'status', v_existing.status, 'replayed', false, 'duplicate', true);
  end if;

  select count(*) into v_open from public.investment_interest_requests
  where user_id = p_user_id and status in ('SUBMITTED', 'IN_REVIEW', 'CONTACTED');
  if v_open >= 5 then raise exception 'INTEREST_OPEN_LIMIT'; end if;

  select count(*) into v_recent from public.investment_interest_requests
  where user_id = p_user_id and created_at > now() - interval '24 hours';
  if v_recent >= 10 then raise exception 'INTEREST_RATE_LIMIT'; end if;

  insert into public.investment_interest_requests(
    user_id, modality, offering_key, offering_label, share_tenths,
    quoted_amount_cop, term_months, message, idempotency_key
  ) values (
    p_user_id, p_modality, p_offering_key, btrim(p_offering_label), p_share_tenths,
    p_quoted_amount_cop, p_term_months, nullif(btrim(coalesce(p_message, '')), ''), p_idempotency_key
  ) returning * into v_row;

  insert into public.investment_interest_request_events(
    request_id, actor_user_id, actor_kind, from_status, to_status, visible_to_user
  ) values (v_row.id, p_user_id, 'USER', null, 'SUBMITTED', true);

  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'replayed', false, 'duplicate', false);
end;
$$;

create function public.withdraw_investment_interest_request_server(
  p_user_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.investment_interest_requests;
begin
  select * into v_row from public.investment_interest_requests
  where id = p_request_id and user_id = p_user_id for update;
  if not found then raise exception 'INTEREST_NOT_FOUND'; end if;
  if v_row.status = 'WITHDRAWN' then
    return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'replayed', true);
  end if;
  if not public.investment_interest_transition_allowed(v_row.status, 'WITHDRAWN') then
    raise exception 'INTEREST_TRANSITION_NOT_ALLOWED';
  end if;
  update public.investment_interest_requests
  set status = 'WITHDRAWN', updated_at = now(), status_changed_at = now(), status_changed_by = p_user_id
  where id = v_row.id;
  insert into public.investment_interest_request_events(
    request_id, actor_user_id, actor_kind, from_status, to_status, visible_to_user
  ) values (v_row.id, p_user_id, 'USER', v_row.status, 'WITHDRAWN', true);
  return jsonb_build_object('id', v_row.id, 'status', 'WITHDRAWN', 'replayed', false);
end;
$$;

create function public.transition_investment_interest_request_server(
  p_actor_user_id uuid,
  p_request_id uuid,
  p_to_status text,
  p_note text,
  p_visible_to_user boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.investment_interest_requests;
  v_note text := btrim(coalesce(p_note, ''));
begin
  if p_actor_user_id is null or p_to_status is null or p_visible_to_user is null then
    raise exception 'ADMIN_ACTOR_FORBIDDEN';
  end if;
  perform set_config('request.jwt.claim.sub', p_actor_user_id::text, true);
  if not exists (select 1 from public.profiles p where p.id = p_actor_user_id and p.role = 'admin')
     or public.get_investment_role() <> 'SUPER_ADMIN' then
    raise exception 'ADMIN_ACTOR_FORBIDDEN';
  end if;
  if p_to_status = 'WITHDRAWN' then raise exception 'INTEREST_TRANSITION_NOT_ALLOWED'; end if;
  if char_length(v_note) < 5 or char_length(v_note) > 500 then raise exception 'INTEREST_NOTE_REQUIRED'; end if;

  select * into v_row from public.investment_interest_requests where id = p_request_id for update;
  if not found then raise exception 'INTEREST_NOT_FOUND'; end if;
  if not public.investment_interest_transition_allowed(v_row.status, p_to_status) then
    raise exception 'INTEREST_TRANSITION_NOT_ALLOWED';
  end if;

  update public.investment_interest_requests
  set status = p_to_status,
      internal_note = v_note,
      user_note = case when p_visible_to_user then v_note else user_note end,
      updated_at = now(), status_changed_at = now(), status_changed_by = p_actor_user_id
  where id = v_row.id;

  insert into public.investment_interest_request_events(
    request_id, actor_user_id, actor_kind, from_status, to_status, note, visible_to_user
  ) values (v_row.id, p_actor_user_id, 'ADMIN', v_row.status, p_to_status, v_note, p_visible_to_user);

  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (
    p_actor_user_id, 'transition_investment_interest_request',
    'investment_interest_requests', v_row.id,
    jsonb_build_object('from', v_row.status, 'to', p_to_status, 'visible_to_user', p_visible_to_user, 'note', v_note)
  );

  return jsonb_build_object('id', v_row.id, 'status', p_to_status);
end;
$$;

revoke all on function public.investment_interest_transition_allowed(text, text) from public, anon, authenticated;
revoke all on function public.submit_investment_interest_request_server(uuid, text, text, text, integer, bigint, integer, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.withdraw_investment_interest_request_server(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.transition_investment_interest_request_server(uuid, uuid, text, text, boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_investment_interest_request_server(uuid, text, text, text, integer, bigint, integer, text, text)
  to service_role;
grant execute on function public.withdraw_investment_interest_request_server(uuid, uuid)
  to service_role;
grant execute on function public.transition_investment_interest_request_server(uuid, uuid, text, text, boolean)
  to service_role;
