-- 0175: follow-up of registered accounts that never submitted an identity document.
--
-- Adds, for the single-operator Superadmin:
--   1. a reviewed list of accounts without a submitted identity document;
--   2. in-app validation reminders shown to the account owner;
--   3. a PREPARED (held, not deliverable) email intent per reminder. No claim,
--      lease or send function exists for it: email stays paused until a later
--      migration and an explicit owner decision activate a worker;
--   4. a logical-closure workflow with a grace period. An account is only
--      eligible when it has no balance, no financial/investment/education
--      history, no open request and no KYC submission. Closure is scheduled
--      first (grace period), can be cancelled, and is finalized only after the
--      grace period and after eligibility is re-checked.
--
-- All access is server-side (service_role) and re-verifies the actor inside the
-- database. Browsers only get two owner-scoped read/ack functions. Every
-- consequential step is written to the append-only public.admin_audit_log.
-- This migration deletes no data.

create table public.account_validation_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sent_by uuid not null,
  message text check (message is null or char_length(message) <= 300),
  created_at timestamptz not null default now(),
  dismissed_at timestamptz
);
create index account_validation_reminders_user_idx
  on public.account_validation_reminders (user_id, created_at desc);
alter table public.account_validation_reminders enable row level security;
revoke all on public.account_validation_reminders from public, anon, authenticated, service_role;

-- Prepared, NOT active. Rows are created HELD and nothing leases or sends them.
create table public.account_validation_email_outbox (
  id uuid primary key default gen_random_uuid(),
  reminder_id uuid not null unique references public.account_validation_reminders(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'HELD' check (status in ('HELD','QUEUED','PROCESSING','SENT','FAILED')),
  created_at timestamptz not null default now()
);
alter table public.account_validation_email_outbox enable row level security;
revoke all on public.account_validation_email_outbox from public, anon, authenticated, service_role;
comment on table public.account_validation_email_outbox is
  'Prepared email intents for validation reminders. HELD means email delivery is intentionally disabled; no worker reads this table yet.';

-- user_id deliberately has no foreign key: the record must outlive the account.
create table public.account_closure_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  email_masked text not null,
  requested_by uuid not null,
  reason text not null check (char_length(btrim(reason)) between 10 and 500),
  status text not null default 'SCHEDULED' check (status in ('SCHEDULED','CANCELLED','COMPLETED')),
  grace_ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 500),
  completed_at timestamptz,
  constraint account_closure_cancel_shape check ((status = 'CANCELLED') = (cancelled_at is not null)),
  constraint account_closure_complete_shape check ((status = 'COMPLETED') = (completed_at is not null))
);
create unique index account_closure_requests_one_scheduled
  on public.account_closure_requests (user_id) where status = 'SCHEDULED';
alter table public.account_closure_requests enable row level security;
revoke all on public.account_closure_requests from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- authorization
create function private.assert_account_followup_actor(p_actor uuid, p_mutating boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles p join public.investment_participant_profiles i on i.user_id = p.id
    where p.id = p_actor and p.role = 'admin'
      and i.investment_role = any (case when p_mutating then array['SUPER_ADMIN','FINANCE_ADMIN']
                                        else array['SUPER_ADMIN','FINANCE_ADMIN','AUDITOR'] end)
  ) then raise exception 'FOLLOWUP_FORBIDDEN'; end if;
end $$;
revoke all on function private.assert_account_followup_actor(uuid, boolean) from public, anon, authenticated, service_role;

-- Reasons an account cannot be closed. Empty array means eligible. Fail closed:
-- any history at all in a financial or request table is a blocker.
create function private.account_closure_blockers(p_user uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare r text[] := '{}';
begin
  if not exists (select 1 from public.profiles where id = p_user) then return array['ACCOUNT_NOT_FOUND']; end if;
  if exists (select 1 from public.profiles where id = p_user and (role <> 'user' or kyc_status <> 'not_submitted')) then r := array_append(r, 'PROFILE_STATE'); end if;
  if exists (select 1 from public.investment_participant_profiles where user_id = p_user and investment_role <> 'PARTICIPANT') then r := array_append(r, 'PRIVILEGED_ROLE'); end if;
  if exists (select 1 from public.kyc_submissions where user_id = p_user) then r := array_append(r, 'KYC_ACTIVITY'); end if;
  if exists (select 1 from public.wallets where user_id = p_user and balance_cents <> 0) then r := array_append(r, 'WALLET_BALANCE'); end if;
  if exists (select 1 from public.transactions where user_id = p_user)
     or exists (select 1 from public.wallet_topup_claims where user_id = p_user)
     or exists (select 1 from public.wallet_crypto_topup_claims where user_id = p_user) then r := array_append(r, 'WALLET_ACTIVITY'); end if;
  if exists (select 1 from public.investment_orders where participant_user_id = p_user)
     or exists (select 1 from public.investment_ledger_entries where participant_user_id = p_user)
     or exists (select 1 from public.investment_payouts where participant_user_id = p_user)
     or exists (select 1 from public.investment_payment_receipts where participant_user_id = p_user)
     or exists (select 1 from public.investment_withdrawal_requests where participant_user_id = p_user)
     or exists (select 1 from public.investment_reinvestment_requests where participant_user_id = p_user) then r := array_append(r, 'INVESTMENT_ACTIVITY'); end if;
  if exists (select 1 from public.investment_interest_requests where user_id = p_user) then r := array_append(r, 'INTEREST_REQUESTS'); end if;
  if exists (select 1 from public.education_orders where user_id = p_user)
     or exists (select 1 from public.education_entitlements where user_id = p_user)
     or exists (select 1 from public.federated_crowdfunding_contributions where contributor_user_id = p_user) then r := array_append(r, 'COMMERCIAL_ACTIVITY'); end if;
  if exists (select 1 from public.reward_ledger_entries where user_id = p_user) then r := array_append(r, 'REWARD_ACTIVITY'); end if;
  return r;
end $$;
revoke all on function private.account_closure_blockers(uuid) from public, anon, authenticated, service_role;

create function private.mask_email(p_email text) returns text
language sql immutable set search_path = '' as $$
  select left(split_part(p_email, '@', 1), 2) || '***@' || split_part(p_email, '@', 2);
$$;
revoke all on function private.mask_email(text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- admin reads
create function public.list_unverified_accounts_server(p_actor uuid, p_limit integer default 50, p_offset integer default 0)
returns table(user_id uuid, email text, full_name text, created_at timestamptz, age_days integer,
              reminder_count bigint, last_reminder_at timestamptz,
              closure_id uuid, closure_grace_ends_at timestamptz, blockers text[], total_count bigint)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_account_followup_actor(p_actor, false);
  if p_limit is null or p_limit < 1 or p_limit > 100 or p_offset is null or p_offset < 0 then
    raise exception 'INVALID_PAGE';
  end if;
  return query
  with base as (
    select p.id, p.email, p.full_name, p.created_at from public.profiles p
    where p.role = 'user' and p.kyc_status = 'not_submitted'
      and not exists (select 1 from public.kyc_submissions s
                      where s.user_id = p.id and s.intake_state = 'submitted')
  )
  select b.id, b.email, b.full_name, b.created_at,
    greatest(0, floor(extract(epoch from now() - b.created_at) / 86400))::integer,
    (select count(*) from public.account_validation_reminders r where r.user_id = b.id),
    (select max(r.created_at) from public.account_validation_reminders r where r.user_id = b.id),
    c.id, c.grace_ends_at, private.account_closure_blockers(b.id),
    count(*) over ()
  from base b
  left join public.account_closure_requests c on c.user_id = b.id and c.status = 'SCHEDULED'
  order by b.created_at asc, b.id asc
  limit p_limit offset p_offset;
end $$;

-- ---------------------------------------------------------------- admin actions
create function public.send_account_validation_reminder_server(p_actor uuid, p_user uuid, p_message text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_msg text := nullif(btrim(coalesce(p_message, '')), '');
begin
  perform private.assert_account_followup_actor(p_actor, true);
  if v_msg is not null and char_length(v_msg) > 300 then raise exception 'MESSAGE_TOO_LONG'; end if;
  perform 1 from public.profiles p where p.id = p_user and p.role = 'user' and p.kyc_status = 'not_submitted'
    and not exists (select 1 from public.kyc_submissions s where s.user_id = p.id and s.intake_state = 'submitted')
    for update;
  if not found then raise exception 'NOT_ELIGIBLE_FOR_REMINDER'; end if;
  if exists (select 1 from public.account_validation_reminders r
             where r.user_id = p_user and r.created_at > now() - interval '7 days') then
    raise exception 'REMINDER_TOO_RECENT';
  end if;
  insert into public.account_validation_reminders(user_id, sent_by, message)
    values (p_user, p_actor, v_msg) returning id into v_id;
  insert into public.account_validation_email_outbox(reminder_id, recipient_user_id) values (v_id, p_user);
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
    values (p_actor, 'account_validation_reminder_sent', 'profiles', p_user,
            jsonb_build_object('reminder_id', v_id, 'channel', 'IN_APP', 'email', 'HELD'));
  return v_id;
end $$;

create function public.schedule_account_closure_server(p_actor uuid, p_user uuid, p_reason text, p_grace_days integer default 30)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_email text; v_blockers text[]; v_reason text := btrim(coalesce(p_reason, ''));
begin
  perform private.assert_account_followup_actor(p_actor, true);
  if char_length(v_reason) < 10 or char_length(v_reason) > 500 then raise exception 'REASON_REQUIRED'; end if;
  if p_grace_days is null or p_grace_days < 7 or p_grace_days > 90 then raise exception 'INVALID_GRACE_PERIOD'; end if;
  if p_user = p_actor then raise exception 'CANNOT_CLOSE_SELF'; end if;
  select email into v_email from public.profiles where id = p_user for update;
  if not found then raise exception 'ACCOUNT_NOT_FOUND'; end if;
  v_blockers := private.account_closure_blockers(p_user);
  if cardinality(v_blockers) > 0 then raise exception 'CLOSURE_BLOCKED:%', array_to_string(v_blockers, ','); end if;
  if exists (select 1 from public.account_closure_requests where user_id = p_user and status = 'SCHEDULED') then
    raise exception 'ALREADY_SCHEDULED';
  end if;
  insert into public.account_closure_requests(user_id, email_masked, requested_by, reason, grace_ends_at)
    values (p_user, private.mask_email(v_email), p_actor, v_reason, now() + make_interval(days => p_grace_days))
    returning id into v_id;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
    values (p_actor, 'account_closure_scheduled', 'profiles', p_user,
            jsonb_build_object('closure_id', v_id, 'reason', v_reason, 'grace_days', p_grace_days));
  return v_id;
end $$;

create function public.cancel_account_closure_server(p_actor uuid, p_closure uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_reason text := btrim(coalesce(p_reason, ''));
begin
  perform private.assert_account_followup_actor(p_actor, true);
  if char_length(v_reason) < 5 or char_length(v_reason) > 500 then raise exception 'REASON_REQUIRED'; end if;
  update public.account_closure_requests
    set status = 'CANCELLED', cancelled_at = now(), cancelled_by = p_actor, cancel_reason = v_reason
    where id = p_closure and status = 'SCHEDULED' returning user_id into v_user;
  if v_user is null then raise exception 'CLOSURE_NOT_SCHEDULED'; end if;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
    values (p_actor, 'account_closure_cancelled', 'profiles', v_user,
            jsonb_build_object('closure_id', p_closure, 'reason', v_reason));
end $$;

-- Step 1 of finalization: lock the request and re-check eligibility after the
-- grace period. Returns the user id the server may then remove through Auth.
create function public.begin_account_closure_server(p_actor uuid, p_closure uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.account_closure_requests; v_blockers text[];
begin
  perform private.assert_account_followup_actor(p_actor, true);
  select * into c from public.account_closure_requests where id = p_closure and status = 'SCHEDULED' for update;
  if not found then raise exception 'CLOSURE_NOT_SCHEDULED'; end if;
  if c.grace_ends_at > now() then raise exception 'GRACE_PERIOD_ACTIVE'; end if;
  perform 1 from public.profiles where id = c.user_id for update;
  v_blockers := private.account_closure_blockers(c.user_id);
  if cardinality(v_blockers) > 0 then raise exception 'CLOSURE_BLOCKED:%', array_to_string(v_blockers, ','); end if;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
    values (p_actor, 'account_closure_finalizing', 'profiles', c.user_id, jsonb_build_object('closure_id', c.id));
  return c.user_id;
end $$;

-- Step 2: only after the Auth user is really gone.
create function public.complete_account_closure_server(p_actor uuid, p_closure uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  perform private.assert_account_followup_actor(p_actor, true);
  select user_id into v_user from public.account_closure_requests where id = p_closure and status = 'SCHEDULED' for update;
  if v_user is null then raise exception 'CLOSURE_NOT_SCHEDULED'; end if;
  if exists (select 1 from auth.users where id = v_user) then raise exception 'ACCOUNT_STILL_EXISTS'; end if;
  update public.account_closure_requests set status = 'COMPLETED', completed_at = now() where id = p_closure;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
    values (p_actor, 'account_closure_completed', 'profiles', v_user, jsonb_build_object('closure_id', p_closure));
end $$;

create function public.list_account_closures_server(p_actor uuid)
returns table(id uuid, user_id uuid, email_masked text, reason text, status text, grace_ends_at timestamptz, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_account_followup_actor(p_actor, false);
  return query select c.id, c.user_id, c.email_masked, c.reason, c.status, c.grace_ends_at, c.created_at
    from public.account_closure_requests c order by c.created_at desc limit 100;
end $$;

-- ---------------------------------------------------------------- owner reads
create function dashboard_private.account_validation_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v_created timestamptz; v_needs boolean; rem record; clo record;
begin
  if uid is null then raise exception 'authentication required' using errcode = '42501'; end if;
  select p.created_at,
         (p.role = 'user' and p.kyc_status = 'not_submitted'
          and not exists (select 1 from public.kyc_submissions s where s.user_id = p.id and s.intake_state = 'submitted'))
    into v_created, v_needs from public.profiles p where p.id = uid;
  if v_needs is not true then return jsonb_build_object('needsDocument', false); end if;
  select r.id, r.message, r.created_at into rem from public.account_validation_reminders r
    where r.user_id = uid and r.dismissed_at is null order by r.created_at desc limit 1;
  select c.grace_ends_at into clo from public.account_closure_requests c
    where c.user_id = uid and c.status = 'SCHEDULED';
  return jsonb_build_object(
    'needsDocument', true,
    'accountAgeDays', greatest(0, floor(extract(epoch from now() - v_created) / 86400))::integer,
    'reminder', case when rem.id is null then null
      else jsonb_build_object('id', rem.id, 'message', rem.message, 'sentAt', rem.created_at) end,
    'closureGraceEndsAt', clo.grace_ends_at);
end $$;

create function dashboard_private.dismiss_account_validation_reminder(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); n integer;
begin
  if uid is null then raise exception 'authentication required' using errcode = '42501'; end if;
  update public.account_validation_reminders set dismissed_at = now()
    where id = p_id and user_id = uid and dismissed_at is null;
  get diagnostics n = row_count;
  return n = 1;
end $$;

revoke all on function
  public.list_unverified_accounts_server(uuid, integer, integer),
  public.send_account_validation_reminder_server(uuid, uuid, text),
  public.schedule_account_closure_server(uuid, uuid, text, integer),
  public.cancel_account_closure_server(uuid, uuid, text),
  public.begin_account_closure_server(uuid, uuid),
  public.complete_account_closure_server(uuid, uuid),
  public.list_account_closures_server(uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  public.list_unverified_accounts_server(uuid, integer, integer),
  public.send_account_validation_reminder_server(uuid, uuid, text),
  public.schedule_account_closure_server(uuid, uuid, text, integer),
  public.cancel_account_closure_server(uuid, uuid, text),
  public.begin_account_closure_server(uuid, uuid),
  public.complete_account_closure_server(uuid, uuid),
  public.list_account_closures_server(uuid)
  to service_role;

-- Owner-facing functions follow the dashboard inbox pattern (0171): the
-- SECURITY DEFINER body lives in a private schema and the public entry points
-- are SECURITY INVOKER wrappers, so no public SECURITY DEFINER function is
-- exposed to browser roles.
revoke all on function dashboard_private.account_validation_status(), dashboard_private.dismiss_account_validation_reminder(uuid)
  from public, anon, authenticated;
grant execute on function dashboard_private.account_validation_status(), dashboard_private.dismiss_account_validation_reminder(uuid) to authenticated;

create function public.my_account_validation_status()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select dashboard_private.account_validation_status(); $$;
create function public.dismiss_account_validation_reminder(p_id uuid)
returns boolean language sql security invoker set search_path = ''
as $$ select dashboard_private.dismiss_account_validation_reminder(p_id); $$;
revoke all on function public.my_account_validation_status(), public.dismiss_account_validation_reminder(uuid) from public, anon, authenticated;
grant execute on function public.my_account_validation_status(), public.dismiss_account_validation_reminder(uuid) to authenticated;
