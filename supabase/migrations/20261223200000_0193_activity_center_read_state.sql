-- 0193: "read" state of the account activity center, shared across devices.
--
-- Until now the activity center remembered what the user had seen only in that
-- browser's localStorage. This adds ONE row per user holding a monotonic
-- "seen through" watermark (the timestamp of the newest event the user marked as
-- seen), so the bell and the timeline agree across phone and desktop.
--
-- Scope and guarantees:
--   * Informational state only. It never gates, hides or alters a notice, a
--     financial fact, a ledger entry or an entitlement; it only lowers the
--     "unseen" counter. No money, KYC, wallet or inventory data is touched.
--   * Owner-only. RLS is enabled with a SELECT policy scoped to auth.uid().
--     Browser roles get no INSERT/UPDATE/DELETE privilege at all: the only write
--     path is mark_activity_center_seen(), which derives the user from auth.uid()
--     and never accepts a user id.
--   * Monotonic and bounded. The watermark can only move forward, and a value in
--     the future is clamped to now() (+ small clock-skew allowance) so a client
--     cannot silence future events.
--   * Fail-soft for the app. If this migration is not applied the API answers 503
--     and the client keeps using its local "seen" marker, exactly as before.
--   * Nothing is deleted. The row is removed only with the auth user (cascade).

create schema if not exists dashboard_private;

create table public.activity_center_read_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  seen_through timestamptz not null,
  updated_at timestamptz not null default now()
);

alter table public.activity_center_read_state enable row level security;
alter table public.activity_center_read_state force row level security;
revoke all on public.activity_center_read_state from public, anon, authenticated, service_role;
grant select on public.activity_center_read_state to authenticated;

create policy activity_center_read_state_owner_select
  on public.activity_center_read_state
  for select to authenticated
  using (user_id = (select auth.uid()));

-- SECURITY DEFINER bodies live in a private schema; the public entry points are
-- SECURITY INVOKER wrappers (same pattern as 0171 / 0175).
create function dashboard_private.my_activity_center_seen()
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v timestamptz;
begin
  if uid is null then raise exception 'authentication required' using errcode = '42501'; end if;
  select seen_through into v from public.activity_center_read_state where user_id = uid;
  return v;
end $$;

create function dashboard_private.mark_activity_center_seen(p_seen_through timestamptz)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_value timestamptz;
  v_result timestamptz;
begin
  if uid is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if p_seen_through is null then raise exception 'seen_through required' using errcode = '22004'; end if;
  -- Never later than "now" (5 minutes of clock skew tolerated).
  v_value := least(p_seen_through, now() + interval '5 minutes');
  insert into public.activity_center_read_state as s (user_id, seen_through, updated_at)
  values (uid, v_value, now())
  on conflict (user_id) do update
    set seen_through = greatest(s.seen_through, excluded.seen_through),
        updated_at = case when excluded.seen_through > s.seen_through then now() else s.updated_at end
  returning s.seen_through into v_result;
  return v_result;
end $$;

revoke all on function dashboard_private.my_activity_center_seen(), dashboard_private.mark_activity_center_seen(timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function dashboard_private.my_activity_center_seen(), dashboard_private.mark_activity_center_seen(timestamptz) to authenticated;

create function public.my_activity_center_seen()
returns timestamptz language sql stable security invoker set search_path = ''
as $$ select dashboard_private.my_activity_center_seen(); $$;
create function public.mark_activity_center_seen(p_seen_through timestamptz)
returns timestamptz language sql security invoker set search_path = ''
as $$ select dashboard_private.mark_activity_center_seen(p_seen_through); $$;
revoke all on function public.my_activity_center_seen(), public.mark_activity_center_seen(timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.my_activity_center_seen(), public.mark_activity_center_seen(timestamptz) to authenticated;
