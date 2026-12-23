-- 0194: transactional email outbox for the final outcome of a COP top-up claim.
--
-- The activity center (bell + timeline) already shows a top-up as "acreditada"
-- or "rechazada". This adds the matching e-mail so the user learns the outcome
-- without opening the app. Same pattern as the interest-request and PISAO loan
-- outboxes (0174 and successors): one idempotent intent per (claim, outcome),
-- leased and sent by the service-role worker scripts/send-interest-emails.mjs.
--
-- Scope and guarantees:
--   * Only FINAL outcomes enqueue: state becomes 'reconciled' or 'rejected'.
--     'submitted' and 'verified' (still pending) never send mail.
--   * The e-mail is generic ("your top-up has news"): no amount, reference,
--     rejection reason or notes are stored in the outbox or sent.
--   * Idempotent: UNIQUE(claim_id, to_state); the trigger is ON CONFLICT DO NOTHING.
--   * The trigger only READS the claim and INSERTS an intent. It never changes
--     the claim, the wallet, the ledger or any entitlement, and cannot block the
--     claim transition (it is an AFTER trigger that only inserts the intent).
--   * Queue rows are not readable by browser roles; only the three worker RPCs
--     are granted, and only to service_role.
--   * Nothing is deleted. Rows cascade only with the claim / auth user.

create table public.wallet_topup_email_outbox (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.wallet_topup_claims(id) on delete cascade,
  to_state text not null check (to_state in ('reconciled', 'rejected')),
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
  constraint wallet_topup_email_unique_outcome unique (claim_id, to_state),
  constraint wallet_topup_email_lease_pair check ((lease_token is null) = (lease_expires_at is null)),
  constraint wallet_topup_email_sent_pair check ((status = 'SENT') = (sent_at is not null))
);
create index wallet_topup_email_outbox_pending_idx
  on public.wallet_topup_email_outbox (available_at, created_at, id)
  where status in ('QUEUED', 'PROCESSING');

alter table public.wallet_topup_email_outbox enable row level security;
revoke all on public.wallet_topup_email_outbox from public, anon, authenticated, service_role;

comment on table public.wallet_topup_email_outbox is
  'Idempotent e-mail intents for the final outcome (reconciled/rejected) of a COP top-up claim. SENT means the provider accepted the message. Carries no amounts or reasons.';

create function public.wallet_topup_enqueue_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.state in ('reconciled', 'rejected') and new.state is distinct from old.state then
    insert into public.wallet_topup_email_outbox(claim_id, to_state, recipient_user_id)
    values (new.id, new.state, new.user_id)
    on conflict (claim_id, to_state) do nothing;
  end if;
  return new;
end $$;

create trigger wallet_topup_claims_enqueue_email
  after update of state on public.wallet_topup_claims
  for each row execute function public.wallet_topup_enqueue_email();

create function public.claim_wallet_topup_emails(p_limit integer default 25, p_lease_seconds integer default 120)
returns table(id uuid, recipient_user_id uuid, to_state text, attempt_count integer, lease_token uuid)
language plpgsql security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'p_limit must be between 1 and 100'; end if;
  if p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 900 then
    raise exception 'p_lease_seconds must be between 30 and 900';
  end if;
  return query
  with candidates as (
    select o.id from public.wallet_topup_email_outbox o
    where o.status in ('QUEUED', 'PROCESSING') and o.available_at <= now()
      and (o.lease_expires_at is null or o.lease_expires_at <= now())
    order by o.available_at, o.created_at, o.id
    for update skip locked limit p_limit
  )
  update public.wallet_topup_email_outbox o
  set status = 'PROCESSING', lease_token = gen_random_uuid(),
      lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      attempt_count = o.attempt_count + 1
  from candidates c where o.id = c.id
  returning o.id, o.recipient_user_id, o.to_state, o.attempt_count, o.lease_token;
end $$;

create function public.complete_wallet_topup_email(p_id uuid, p_lease_token uuid, p_provider_message_id text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update public.wallet_topup_email_outbox
  set status = 'SENT', sent_at = now(), provider_message_id = left(p_provider_message_id, 200),
      lease_token = null, lease_expires_at = null, last_error = null
  where id = p_id and lease_token = p_lease_token and status = 'PROCESSING' and lease_expires_at > now();
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

-- Retries with backoff; after 5 attempts the intent becomes FAILED (terminal).
create function public.fail_wallet_topup_email(p_id uuid, p_lease_token uuid, p_error text, p_retry_after_seconds integer default 300)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update public.wallet_topup_email_outbox
  set status = case when attempt_count >= 5 then 'FAILED' else 'QUEUED' end,
      available_at = now() + make_interval(secs => greatest(coalesce(p_retry_after_seconds, 300), 30)),
      lease_token = null, lease_expires_at = null, last_error = left(coalesce(p_error, 'send failed'), 1000)
  where id = p_id and lease_token = p_lease_token and status = 'PROCESSING';
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

revoke all on function public.wallet_topup_enqueue_email() from public, anon, authenticated, service_role;
revoke all on function public.claim_wallet_topup_emails(integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.complete_wallet_topup_email(uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.fail_wallet_topup_email(uuid, uuid, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.claim_wallet_topup_emails(integer, integer) to service_role;
grant execute on function public.complete_wallet_topup_email(uuid, uuid, text) to service_role;
grant execute on function public.fail_wallet_topup_email(uuid, uuid, text, integer) to service_role;
