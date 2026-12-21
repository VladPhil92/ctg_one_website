-- PISÁO mutuo: transactional email outbox.
-- An admin decision on a mutuo (payment confirmed, rejected, installment paid)
-- enqueues exactly one email intent. A service-role worker leases and sends it.
-- The email is generic: no amounts, notes, schedule or contract text.
-- Queue rows are never readable by browser roles.

create table public.pisao_loan_email_outbox (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique references public.pisao_loan_events(id) on delete cascade,
  loan_id uuid not null references public.pisao_loans(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('PAYMENT_CONFIRMED', 'REJECTED', 'INSTALLMENT_PAID')),
  status text not null default 'QUEUED' check (status in ('QUEUED', 'PROCESSING', 'SENT', 'FAILED')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  available_at timestamptz not null default now(),
  lease_token uuid,
  lease_expires_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  last_error text check (last_error is null or char_length(last_error) <= 1000),
  created_at timestamptz not null default now(),
  constraint pisao_email_lease_pair check ((lease_token is null) = (lease_expires_at is null)),
  constraint pisao_email_sent_pair check ((status = 'SENT') = (sent_at is not null))
);
create index pisao_loan_email_outbox_pending_idx
  on public.pisao_loan_email_outbox (available_at, created_at, id)
  where status in ('QUEUED', 'PROCESSING');

alter table public.pisao_loan_email_outbox enable row level security;
revoke all on public.pisao_loan_email_outbox from public, anon, authenticated, service_role;

comment on table public.pisao_loan_email_outbox is
  'Idempotent email intents for admin decisions on PISAO mutuos. SENT means the provider accepted the message.';

create function public.pisao_loan_enqueue_email()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if new.actor_kind <> 'ADMIN' or new.event_type not in ('PAYMENT_CONFIRMED', 'REJECTED', 'INSTALLMENT_PAID') then
    return new;
  end if;
  select l.user_id into v_user from public.pisao_loans l where l.id = new.loan_id;
  if v_user is null then return new; end if;
  insert into public.pisao_loan_email_outbox(event_id, loan_id, recipient_user_id, event_type)
  values (new.id, new.loan_id, v_user, new.event_type)
  on conflict (event_id) do nothing;
  return new;
end $$;

create trigger pisao_loan_events_enqueue_email
  after insert on public.pisao_loan_events
  for each row execute function public.pisao_loan_enqueue_email();

create function public.claim_pisao_loan_emails(p_limit integer default 25, p_lease_seconds integer default 120)
returns table(id uuid, recipient_user_id uuid, event_type text, attempt_count integer, lease_token uuid)
language plpgsql security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'p_limit must be between 1 and 100'; end if;
  if p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 900 then
    raise exception 'p_lease_seconds must be between 30 and 900';
  end if;
  return query
  with candidates as (
    select o.id from public.pisao_loan_email_outbox o
    where o.status in ('QUEUED', 'PROCESSING') and o.available_at <= now()
      and (o.lease_expires_at is null or o.lease_expires_at <= now())
    order by o.available_at, o.created_at, o.id
    for update skip locked limit p_limit
  )
  update public.pisao_loan_email_outbox o
  set status = 'PROCESSING', lease_token = gen_random_uuid(),
      lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      attempt_count = o.attempt_count + 1
  from candidates c where o.id = c.id
  returning o.id, o.recipient_user_id, o.event_type, o.attempt_count, o.lease_token;
end $$;

create function public.complete_pisao_loan_email(p_id uuid, p_lease_token uuid, p_provider_message_id text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update public.pisao_loan_email_outbox
  set status = 'SENT', sent_at = now(), provider_message_id = left(p_provider_message_id, 200),
      lease_token = null, lease_expires_at = null, last_error = null
  where id = p_id and lease_token = p_lease_token and status = 'PROCESSING' and lease_expires_at > now();
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

-- Retries with backoff; after 5 attempts the intent becomes FAILED (terminal).
create function public.fail_pisao_loan_email(p_id uuid, p_lease_token uuid, p_error text, p_retry_after_seconds integer default 300)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update public.pisao_loan_email_outbox
  set status = case when attempt_count >= 5 then 'FAILED' else 'QUEUED' end,
      available_at = now() + make_interval(secs => greatest(coalesce(p_retry_after_seconds, 300), 30)),
      lease_token = null, lease_expires_at = null, last_error = left(coalesce(p_error, 'send failed'), 1000)
  where id = p_id and lease_token = p_lease_token and status = 'PROCESSING';
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

revoke all on function public.pisao_loan_enqueue_email() from public, anon, authenticated, service_role;
revoke all on function public.claim_pisao_loan_emails(integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.complete_pisao_loan_email(uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.fail_pisao_loan_email(uuid, uuid, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.claim_pisao_loan_emails(integer, integer) to service_role;
grant execute on function public.complete_pisao_loan_email(uuid, uuid, text) to service_role;
grant execute on function public.fail_pisao_loan_email(uuid, uuid, text, integer) to service_role;
