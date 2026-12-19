-- D-01K: persistent, owner-scoped in-app investment notifications.
-- No balances, payment records or external delivery are modified.
create table public.dashboard_notification_inbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid not null,
  kind text not null check (kind in ('PENDING_BANK_VERIFICATION','PAYMENT_VERIFIED','ALLOCATED','REJECTED','CANCELLED','EXPIRED')),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (user_id, order_id, kind)
);
create index dashboard_notification_inbox_user_idx
  on public.dashboard_notification_inbox(user_id, created_at desc, id desc);
create index dashboard_notification_inbox_unread_idx
  on public.dashboard_notification_inbox(user_id) where read_at is null;

alter table public.dashboard_notification_inbox enable row level security;
revoke all on public.dashboard_notification_inbox from public, anon, authenticated;
grant select on public.dashboard_notification_inbox to authenticated;
create policy dashboard_notification_inbox_own_read
  on public.dashboard_notification_inbox for select to authenticated
  using (user_id = (select auth.uid()));
grant update (read_at) on public.dashboard_notification_inbox to authenticated;
create policy dashboard_notification_inbox_own_mark
  on public.dashboard_notification_inbox for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- A participant can acknowledge a notification once. The server sets the
-- timestamp and subsequent updates cannot erase or backdate the acknowledgement.
create function public.stamp_dashboard_notification_read()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.read_at := coalesce(old.read_at, now());
  return new;
end;
$$;
revoke all on function public.stamp_dashboard_notification_read() from public, anon, authenticated;
create trigger dashboard_notification_read_stamp
  before update of read_at on public.dashboard_notification_inbox
  for each row execute function public.stamp_dashboard_notification_read();

create function public.capture_dashboard_investment_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.status is not distinct from old.status then return new; end if;
  end if;
  if new.status in ('PENDING_BANK_VERIFICATION','PAYMENT_VERIFIED','ALLOCATED','REJECTED','CANCELLED','EXPIRED') then
    insert into public.dashboard_notification_inbox(user_id, order_id, kind, created_at)
    values (new.participant_user_id, new.id, new.status, now())
    on conflict (user_id, order_id, kind) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.capture_dashboard_investment_notification() from public, anon, authenticated;
create trigger dashboard_investment_notification_capture
  after insert or update of status on public.investment_orders
  for each row execute function public.capture_dashboard_investment_notification();

-- Existing orders contribute their current state only. Earlier transitions
-- cannot be reconstructed from the current order row.
insert into public.dashboard_notification_inbox(user_id, order_id, kind, created_at)
select participant_user_id, id, status, coalesce(updated_at, created_at)
from public.investment_orders
where status in ('PENDING_BANK_VERIFICATION','PAYMENT_VERIFIED','ALLOCATED','REJECTED','CANCELLED','EXPIRED')
on conflict (user_id, order_id, kind) do nothing;

