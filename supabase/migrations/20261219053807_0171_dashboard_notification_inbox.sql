-- Dashboard inbox projection. Internal delivery queues remain inaccessible.
create schema if not exists dashboard_private;
revoke all on schema dashboard_private from public, anon, authenticated;
grant usage on schema dashboard_private to authenticated;

create table dashboard_private.notification_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  delivery_id uuid not null references public.system_notification_deliveries(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, delivery_id)
);
alter table dashboard_private.notification_reads enable row level security;
revoke all on dashboard_private.notification_reads from public, anon, authenticated;

-- IN_APP intents become visible in this projection when materialized and due.
-- This does not acknowledge transport delivery or expose event variables.
create function dashboard_private.inbox()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  result jsonb;
begin
  if uid is null then raise exception 'authentication required' using errcode = '42501'; end if;
  with eligible as (
    select d.id, d.created_at, d.template_key, r.read_at
    from public.system_notification_deliveries d
    join public.system_notification_templates t
      on t.template_key = d.template_key and t.version = d.template_version
    left join dashboard_private.notification_reads r on r.delivery_id = d.id and r.user_id = uid
    where d.recipient_user_id = uid and d.channel = 'IN_APP'
      and d.status in ('QUEUED','PROCESSING','SENT') and d.available_at <= now()
      and t.channel = 'IN_APP' and t.enabled
      and d.template_key in ('investment.payment.reconciled','investment.payout.confirmed')
  ), recent as (
    select * from eligible order by created_at desc, id desc limit 50
  )
  select jsonb_build_object(
    'unread', (select count(*) from eligible where read_at is null),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', id, 'createdAt', created_at, 'readAt', read_at,
      'kind', template_key
    ) order by created_at desc, id desc) from recent), '[]'::jsonb)
  ) into result;
  return result;
end $$;

create function dashboard_private.mark_read(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'authentication required' using errcode = '42501'; end if;
  insert into dashboard_private.notification_reads(user_id, delivery_id)
  select uid, d.id from public.system_notification_deliveries d
  join public.system_notification_templates t
    on t.template_key = d.template_key and t.version = d.template_version
  where d.id = p_id and d.recipient_user_id = uid and d.channel = 'IN_APP'
    and d.status in ('QUEUED','PROCESSING','SENT') and d.available_at <= now()
    and t.channel = 'IN_APP' and t.enabled
    and d.template_key in ('investment.payment.reconciled','investment.payout.confirmed')
  on conflict (user_id, delivery_id) do nothing;
  return exists(select 1 from dashboard_private.notification_reads r where r.user_id = uid and r.delivery_id = p_id);
end $$;

revoke all on function dashboard_private.inbox(), dashboard_private.mark_read(uuid) from public, anon, authenticated;
grant execute on function dashboard_private.inbox(), dashboard_private.mark_read(uuid) to authenticated;

create function public.dashboard_notification_inbox()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select dashboard_private.inbox(); $$;
create function public.dashboard_notification_mark_read(p_id uuid)
returns boolean language sql security invoker set search_path = ''
as $$ select dashboard_private.mark_read(p_id); $$;
revoke all on function public.dashboard_notification_inbox(), public.dashboard_notification_mark_read(uuid) from public, anon, authenticated;
grant execute on function public.dashboard_notification_inbox(), public.dashboard_notification_mark_read(uuid) to authenticated;
