-- 0205: transactional email outbox for Vantage credit study requests.
--
-- Closes the "avisos por correo de estado" item of docs/product/VANTAGE_CREDIT.md. Same pattern as the wallet
-- top-up (0194) and share purchase (0199) outboxes: one idempotent intent per (request, event, recipient), leased
-- and sent by the service-role worker scripts/send-interest-emails.mjs.
--
-- Scope and guarantees:
--   * Applicant notices: the request was received (REQUESTED), moved to study (IN_STUDY) or got a study outcome
--     (APPROVED / REJECTED). CANCELLED never mails: the user did it themselves.
--   * Admin notice: one mail per SUPER_ADMIN when a new request arrives, so the only reviewer learns of it.
--   * The mail is generic: no amount, entity, profile, decision, decision note, phone or document is stored in the
--     outbox or sent. Whether a study was approved is read inside the account, never in an inbox.
--   * Idempotent: UNIQUE(request_id, event_type, recipient_user_id); the trigger is ON CONFLICT DO NOTHING.
--   * The triggers only READ the request and INSERT an intent, as AFTER triggers: they cannot block or change a
--     request transition, and never touch Wallet, ledger, CTGO or any disbursement (there is none).
--   * Queue rows are not readable by browser roles; only the three worker RPCs are granted, to service_role.
--   * Nothing is deleted. Rows cascade only with the request / auth user.
-- Ships harmless while the credit service is OFF: no request can exist, so nothing is enqueued.

create table public.vantage_credit_email_outbox (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.vantage_credit_requests(id) on delete cascade,
  event_type text not null check (event_type in ('REQUESTED', 'IN_STUDY', 'APPROVED', 'REJECTED')),
  audience text not null check (audience in ('APPLICANT', 'ADMIN')),
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'QUEUED' check (status in ('QUEUED', 'PROCESSING', 'SENT', 'FAILED')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  available_at timestamptz not null default now(),
  lease_token uuid,
  lease_expires_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  last_error text check (last_error is null or char_length(last_error) <= 1000),
  created_at timestamptz not null default now(),
  constraint vantage_email_unique_intent unique (request_id, event_type, recipient_user_id),
  constraint vantage_email_audience_event check (audience = 'APPLICANT' or event_type = 'REQUESTED'),
  constraint vantage_email_lease_pair check ((lease_token is null) = (lease_expires_at is null)),
  constraint vantage_email_sent_pair check ((status = 'SENT') = (sent_at is not null))
);
create index vantage_credit_email_outbox_pending_idx
  on public.vantage_credit_email_outbox (available_at, created_at, id)
  where status in ('QUEUED', 'PROCESSING');

alter table public.vantage_credit_email_outbox enable row level security;
revoke all on public.vantage_credit_email_outbox from public, anon, authenticated, service_role;

comment on table public.vantage_credit_email_outbox is
  'Idempotent e-mail intents for Vantage credit study requests (received, in study, outcome). SENT means the provider accepted the message. Carries no amounts, decisions or notes.';

create function public.vantage_credit_enqueue_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'REQUESTED' then
      insert into public.vantage_credit_email_outbox(request_id, event_type, audience, recipient_user_id)
      values (new.id, 'REQUESTED', 'APPLICANT', new.user_id)
      on conflict (request_id, event_type, recipient_user_id) do nothing;
      insert into public.vantage_credit_email_outbox(request_id, event_type, audience, recipient_user_id)
      select new.id, 'REQUESTED', 'ADMIN', a.user_id
      from public.investment_participant_profiles a
      join public.profiles p on p.id = a.user_id and p.role = 'admin'
      where a.investment_role = 'SUPER_ADMIN'
      on conflict (request_id, event_type, recipient_user_id) do nothing;
    end if;
  elsif new.status in ('IN_STUDY', 'APPROVED', 'REJECTED') and new.status is distinct from old.status then
    insert into public.vantage_credit_email_outbox(request_id, event_type, audience, recipient_user_id)
    values (new.id, new.status, 'APPLICANT', new.user_id)
    on conflict (request_id, event_type, recipient_user_id) do nothing;
  end if;
  return new;
end $$;

create trigger vantage_credit_requests_enqueue_email
  after insert or update of status on public.vantage_credit_requests
  for each row execute function public.vantage_credit_enqueue_email();

create function public.claim_vantage_credit_emails(p_limit integer default 25, p_lease_seconds integer default 120)
returns table(id uuid, recipient_user_id uuid, audience text, event_type text, attempt_count integer, lease_token uuid)
language plpgsql security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'p_limit must be between 1 and 100'; end if;
  if p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 900 then
    raise exception 'p_lease_seconds must be between 30 and 900';
  end if;
  return query
  with candidates as (
    select o.id from public.vantage_credit_email_outbox o
    where o.status in ('QUEUED', 'PROCESSING') and o.available_at <= now()
      and (o.lease_expires_at is null or o.lease_expires_at <= now())
    order by o.available_at, o.created_at, o.id
    for update skip locked limit p_limit
  )
  update public.vantage_credit_email_outbox o
  set status = 'PROCESSING', lease_token = gen_random_uuid(),
      lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      attempt_count = o.attempt_count + 1
  from candidates c where o.id = c.id
  returning o.id, o.recipient_user_id, o.audience, o.event_type, o.attempt_count, o.lease_token;
end $$;

create function public.complete_vantage_credit_email(p_id uuid, p_lease_token uuid, p_provider_message_id text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update public.vantage_credit_email_outbox
  set status = 'SENT', sent_at = now(), provider_message_id = left(p_provider_message_id, 200),
      lease_token = null, lease_expires_at = null, last_error = null
  where id = p_id and lease_token = p_lease_token and status = 'PROCESSING' and lease_expires_at > now();
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

-- Retries with backoff; after 5 attempts the intent becomes FAILED (terminal).
create function public.fail_vantage_credit_email(p_id uuid, p_lease_token uuid, p_error text, p_retry_after_seconds integer default 300)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update public.vantage_credit_email_outbox
  set status = case when attempt_count >= 5 then 'FAILED' else 'QUEUED' end,
      available_at = now() + make_interval(secs => greatest(coalesce(p_retry_after_seconds, 300), 30)),
      lease_token = null, lease_expires_at = null, last_error = left(coalesce(p_error, 'send failed'), 1000)
  where id = p_id and lease_token = p_lease_token and status = 'PROCESSING';
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

revoke all on function public.vantage_credit_enqueue_email() from public, anon, authenticated, service_role;
revoke all on function public.claim_vantage_credit_emails(integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.complete_vantage_credit_email(uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.fail_vantage_credit_email(uuid, uuid, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.claim_vantage_credit_emails(integer, integer) to service_role;
grant execute on function public.complete_vantage_credit_email(uuid, uuid, text) to service_role;
grant execute on function public.fail_vantage_credit_email(uuid, uuid, text, integer) to service_role;
