-- Investment interest requests: transactional email outbox.
-- A visible admin status change enqueues exactly one email intent. A
-- service-role worker leases intents and sends them through the email provider.
-- The email carries only a generic "your request changed" notice: no internal
-- or user notes, no amounts. Queue rows are never readable by browser roles.

create table public.investment_interest_email_outbox (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique references public.investment_interest_request_events(id) on delete cascade,
  request_id uuid not null references public.investment_interest_requests(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  to_status text not null,
  status text not null default 'QUEUED' check (status in ('QUEUED', 'PROCESSING', 'SENT', 'FAILED')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  available_at timestamptz not null default now(),
  lease_token uuid,
  lease_expires_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  last_error text check (last_error is null or char_length(last_error) <= 1000),
  created_at timestamptz not null default now(),
  constraint interest_email_lease_pair check ((lease_token is null) = (lease_expires_at is null)),
  constraint interest_email_sent_pair check ((status = 'SENT') = (sent_at is not null))
);
create index investment_interest_email_outbox_pending_idx
  on public.investment_interest_email_outbox (available_at, created_at, id)
  where status in ('QUEUED', 'PROCESSING');

alter table public.investment_interest_email_outbox enable row level security;
revoke all on public.investment_interest_email_outbox from public, anon, authenticated, service_role;

comment on table public.investment_interest_email_outbox is
  'Idempotent email intents for visible admin status changes of investment interest requests. SENT means the provider accepted the message.';

create function public.investment_interest_enqueue_email()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if new.actor_kind <> 'ADMIN' or not new.visible_to_user then return new; end if;
  select r.user_id into v_user from public.investment_interest_requests r where r.id = new.request_id;
  if v_user is null then return new; end if;
  insert into public.investment_interest_email_outbox(event_id, request_id, recipient_user_id, to_status)
  values (new.id, new.request_id, v_user, new.to_status)
  on conflict (event_id) do nothing;
  return new;
end $$;

create trigger investment_interest_events_enqueue_email
  after insert on public.investment_interest_request_events
  for each row execute function public.investment_interest_enqueue_email();

create function public.claim_investment_interest_emails(p_limit integer default 25, p_lease_seconds integer default 120)
returns table(id uuid, recipient_user_id uuid, to_status text, attempt_count integer, lease_token uuid)
language plpgsql security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'p_limit must be between 1 and 100'; end if;
  if p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 900 then
    raise exception 'p_lease_seconds must be between 30 and 900';
  end if;
  return query
  with candidates as (
    select o.id from public.investment_interest_email_outbox o
    where o.status in ('QUEUED', 'PROCESSING') and o.available_at <= now()
      and (o.lease_expires_at is null or o.lease_expires_at <= now())
    order by o.available_at, o.created_at, o.id
    for update skip locked limit p_limit
  )
  update public.investment_interest_email_outbox o
  set status = 'PROCESSING', lease_token = gen_random_uuid(),
      lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      attempt_count = o.attempt_count + 1
  from candidates c where o.id = c.id
  returning o.id, o.recipient_user_id, o.to_status, o.attempt_count, o.lease_token;
end $$;

create function public.complete_investment_interest_email(p_id uuid, p_lease_token uuid, p_provider_message_id text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update public.investment_interest_email_outbox
  set status = 'SENT', sent_at = now(), provider_message_id = left(p_provider_message_id, 200),
      lease_token = null, lease_expires_at = null, last_error = null
  where id = p_id and lease_token = p_lease_token and status = 'PROCESSING' and lease_expires_at > now();
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

-- Retries with backoff; after 5 attempts the intent becomes FAILED (terminal).
create function public.fail_investment_interest_email(p_id uuid, p_lease_token uuid, p_error text, p_retry_after_seconds integer default 300)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update public.investment_interest_email_outbox
  set status = case when attempt_count >= 5 then 'FAILED' else 'QUEUED' end,
      available_at = now() + make_interval(secs => greatest(coalesce(p_retry_after_seconds, 300), 30)),
      lease_token = null, lease_expires_at = null, last_error = left(coalesce(p_error, 'send failed'), 1000)
  where id = p_id and lease_token = p_lease_token and status = 'PROCESSING';
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

revoke all on function public.investment_interest_enqueue_email() from public, anon, authenticated, service_role;
revoke all on function public.claim_investment_interest_emails(integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.complete_investment_interest_email(uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.fail_investment_interest_email(uuid, uuid, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.claim_investment_interest_emails(integer, integer) to service_role;
grant execute on function public.complete_investment_interest_email(uuid, uuid, text) to service_role;
grant execute on function public.fail_investment_interest_email(uuid, uuid, text, integer) to service_role;
