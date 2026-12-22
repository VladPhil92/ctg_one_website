-- 0189: activate the validation-reminder email for accounts without an identity document.
--
-- 0175 prepared a HELD email intent per reminder with no worker. This migration:
--   1. gives the outbox the same lease/retry columns as the other notice outboxes;
--   2. new reminders are created QUEUED (not HELD). Rows already HELD stay HELD and
--      are never sent: they are stale intents from before the owner decision;
--   3. adds service-role claim / complete / fail functions for the existing worker
--      (scripts/send-interest-emails.mjs, scheduled by GitHub Actions);
--   4. adds a bounded batch sender with the same eligibility, 7-day frequency
--      limit and audit trail as the single reminder. The batch never raises for a
--      single account: each account gets an explicit outcome.
-- The email is generic (no amounts or notes) and links to /dashboard/kyc.
-- Accounts that turned notices off keep the in-app reminder but get no email.

alter table public.account_validation_email_outbox
  add column attempt_count integer not null default 0 check (attempt_count >= 0),
  add column available_at timestamptz not null default now(),
  add column lease_token uuid,
  add column lease_expires_at timestamptz,
  add column sent_at timestamptz,
  add column provider_message_id text,
  add column last_error text check (last_error is null or char_length(last_error) <= 1000);
alter table public.account_validation_email_outbox
  add constraint account_validation_email_lease_pair check ((lease_token is null) = (lease_expires_at is null)),
  add constraint account_validation_email_sent_pair check ((status = 'SENT') = (sent_at is not null));
alter table public.account_validation_email_outbox alter column status set default 'QUEUED';
create index account_validation_email_outbox_pending_idx
  on public.account_validation_email_outbox (available_at, created_at, id)
  where status in ('QUEUED', 'PROCESSING');
comment on table public.account_validation_email_outbox is
  'Email intents for validation reminders. QUEUED/PROCESSING are delivered by the notice worker; legacy HELD rows are never delivered.';

-- Shared logic. Returns an outcome instead of raising so batches keep going.
create function private.queue_account_validation_reminder(p_actor uuid, p_user uuid, p_message text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_opt_out boolean;
begin
  perform 1 from public.profiles p where p.id = p_user and p.role = 'user' and p.kyc_status = 'not_submitted'
    and not exists (select 1 from public.kyc_submissions s where s.user_id = p.id and s.intake_state = 'submitted')
    for update;
  if not found then return 'NOT_ELIGIBLE'; end if;
  if exists (select 1 from public.account_validation_reminders r
             where r.user_id = p_user and r.created_at > now() - interval '7 days') then
    return 'TOO_RECENT';
  end if;
  select coalesce(u.raw_user_meta_data #>> '{dashboard_preferences,emailInterestNotices}' = 'false', false)
    into v_opt_out from auth.users u where u.id = p_user;
  if not found then return 'NOT_ELIGIBLE'; end if;
  insert into public.account_validation_reminders(user_id, sent_by, message)
    values (p_user, p_actor, p_message) returning id into v_id;
  if not v_opt_out then
    insert into public.account_validation_email_outbox(reminder_id, recipient_user_id, status)
      values (v_id, p_user, 'QUEUED');
  end if;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
    values (p_actor, 'account_validation_reminder_sent', 'profiles', p_user,
            jsonb_build_object('reminder_id', v_id, 'channel', 'IN_APP',
                               'email', case when v_opt_out then 'SKIPPED_OPT_OUT' else 'QUEUED' end));
  return case when v_opt_out then 'IN_APP_ONLY' else 'QUEUED' end;
end $$;
revoke all on function private.queue_account_validation_reminder(uuid, uuid, text) from public, anon, authenticated, service_role;

create or replace function public.send_account_validation_reminder_server(p_actor uuid, p_user uuid, p_message text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_msg text := nullif(btrim(coalesce(p_message, '')), ''); v_out text; v_id uuid;
begin
  perform private.assert_account_followup_actor(p_actor, true);
  if v_msg is not null and char_length(v_msg) > 300 then raise exception 'MESSAGE_TOO_LONG'; end if;
  v_out := private.queue_account_validation_reminder(p_actor, p_user, v_msg);
  if v_out = 'NOT_ELIGIBLE' then raise exception 'NOT_ELIGIBLE_FOR_REMINDER'; end if;
  if v_out = 'TOO_RECENT' then raise exception 'REMINDER_TOO_RECENT'; end if;
  select r.id into v_id from public.account_validation_reminders r where r.user_id = p_user order by r.created_at desc limit 1;
  return v_id;
end $$;

create function public.send_account_validation_reminders_batch_server(p_actor uuid, p_users uuid[], p_message text default null)
returns table(user_id uuid, outcome text)
language plpgsql security definer set search_path = '' as $$
declare v_msg text := nullif(btrim(coalesce(p_message, '')), ''); u uuid;
begin
  perform private.assert_account_followup_actor(p_actor, true);
  if v_msg is not null and char_length(v_msg) > 300 then raise exception 'MESSAGE_TOO_LONG'; end if;
  if p_users is null or cardinality(p_users) < 1 or cardinality(p_users) > 50 then raise exception 'INVALID_BATCH'; end if;
  for u in select distinct x from unnest(p_users) x order by x loop
    user_id := u;
    outcome := private.queue_account_validation_reminder(p_actor, u, v_msg);
    return next;
  end loop;
end $$;

create function public.claim_account_validation_emails(p_limit integer default 25, p_lease_seconds integer default 120)
returns table(id uuid, recipient_user_id uuid, attempt_count integer, lease_token uuid, still_pending boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'p_limit must be between 1 and 100'; end if;
  if p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 900 then
    raise exception 'p_lease_seconds must be between 30 and 900';
  end if;
  return query
  with candidates as (
    select o.id from public.account_validation_email_outbox o
    where o.status in ('QUEUED', 'PROCESSING') and o.available_at <= now()
      and (o.lease_expires_at is null or o.lease_expires_at <= now())
    order by o.available_at, o.created_at, o.id
    for update skip locked limit p_limit
  ), leased as (
    update public.account_validation_email_outbox o
    set status = 'PROCESSING', lease_token = gen_random_uuid(),
        lease_expires_at = now() + make_interval(secs => p_lease_seconds),
        attempt_count = o.attempt_count + 1
    from candidates c where o.id = c.id
    returning o.id, o.recipient_user_id, o.attempt_count, o.lease_token
  )
  select l.id, l.recipient_user_id, l.attempt_count, l.lease_token,
    exists (select 1 from public.profiles p where p.id = l.recipient_user_id
            and p.role = 'user' and p.kyc_status = 'not_submitted'
            and not exists (select 1 from public.kyc_submissions s where s.user_id = p.id and s.intake_state = 'submitted'))
  from leased l;
end $$;

create function public.complete_account_validation_email(p_id uuid, p_lease_token uuid, p_provider_message_id text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update public.account_validation_email_outbox
  set status = 'SENT', sent_at = now(), provider_message_id = left(p_provider_message_id, 200),
      lease_token = null, lease_expires_at = null, last_error = null
  where id = p_id and lease_token = p_lease_token and status = 'PROCESSING' and lease_expires_at > now();
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

create function public.fail_account_validation_email(p_id uuid, p_lease_token uuid, p_error text, p_retry_after_seconds integer default 300)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update public.account_validation_email_outbox
  set status = case when attempt_count >= 5 then 'FAILED' else 'QUEUED' end,
      available_at = now() + make_interval(secs => greatest(coalesce(p_retry_after_seconds, 300), 30)),
      lease_token = null, lease_expires_at = null, last_error = left(coalesce(p_error, 'send failed'), 1000)
  where id = p_id and lease_token = p_lease_token and status = 'PROCESSING';
  get diagnostics v_n = row_count;
  return v_n = 1;
end $$;

revoke all on function
  public.send_account_validation_reminders_batch_server(uuid, uuid[], text),
  public.claim_account_validation_emails(integer, integer),
  public.complete_account_validation_email(uuid, uuid, text),
  public.fail_account_validation_email(uuid, uuid, text, integer)
  from public, anon, authenticated, service_role;
grant execute on function
  public.send_account_validation_reminders_batch_server(uuid, uuid[], text),
  public.claim_account_validation_emails(integer, integer),
  public.complete_account_validation_email(uuid, uuid, text),
  public.fail_account_validation_email(uuid, uuid, text, integer)
  to service_role;
