\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  event_id uuid;
  delivery uuid;
  inbox jsonb;
begin
  if has_table_privilege('authenticated','public.system_notification_deliveries','SELECT')
    or has_table_privilege('authenticated','dashboard_private.notification_reads','INSERT')
    or has_function_privilege('anon','public.dashboard_notification_inbox()','EXECUTE') then
    raise exception 'notification boundary exposed';
  end if;
  insert into auth.users(id, email) values
    (a, a::text || '@example.invalid'), (b, b::text || '@example.invalid');
  event_id := public._append_domain_event('investment.payment.reconciled','investment_order',
    gen_random_uuid(), 'dashboard-smoke:' || a::text,
    jsonb_build_object('participant_user_id', a, 'amount_cents', 100, 'currency', 'COP'), now());
  insert into public.system_notification_deliveries(domain_event_id,recipient_user_id,channel,template_key,template_version)
    values(event_id,a,'IN_APP','investment.payment.reconciled',1) returning id into delivery;
  perform set_config('request.jwt.claim.sub', b::text, true);
  if (public.dashboard_notification_inbox()->>'unread')::int <> 0
     or public.dashboard_notification_mark_read(delivery) then raise exception 'foreign notification exposed'; end if;
  perform set_config('request.jwt.claim.sub', a::text, true);
  inbox := public.dashboard_notification_inbox();
  if (inbox->>'unread')::int <> 1 or jsonb_array_length(inbox->'items') <> 1 then
    raise exception 'notification missing';
  end if;
  if not public.dashboard_notification_mark_read(delivery) then raise exception 'first receipt failed'; end if;
  if not public.dashboard_notification_mark_read(delivery) then raise exception 'repeat receipt failed'; end if;
  inbox := public.dashboard_notification_inbox();
  if (inbox->>'unread')::int <> 0 then raise exception 'read receipt not idempotent'; end if;
end $$;
rollback;
