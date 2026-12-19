\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email,aud,role) values
 ('00000000-0000-4000-8000-00000000a101','inbox-a@example.invalid','authenticated','authenticated'),
 ('00000000-0000-4000-8000-00000000a102','inbox-b@example.invalid','authenticated','authenticated');
insert into public.dashboard_notification_inbox(id,user_id,order_id,kind) values
 ('00000000-0000-4000-8000-00000000b101','00000000-0000-4000-8000-00000000a101','00000000-0000-4000-8000-00000000c101','ALLOCATED'),
 ('00000000-0000-4000-8000-00000000b102','00000000-0000-4000-8000-00000000a102','00000000-0000-4000-8000-00000000c102','REJECTED');

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-00000000a101',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-00000000a101","role":"authenticated"}',true);
do $$
begin
  if (select count(*) from public.dashboard_notification_inbox) <> 1 then
    raise exception 'inbox must expose only the current owner';
  end if;
  update public.dashboard_notification_inbox set read_at = null;
  if not exists (select 1 from public.dashboard_notification_inbox where read_at is not null) then
    raise exception 'read acknowledgement must be server-stamped';
  end if;
  if has_column_privilege('authenticated','public.dashboard_notification_inbox','kind','UPDATE')
     or has_table_privilege('authenticated','public.dashboard_notification_inbox','INSERT') then
    raise exception 'participants must not create or change notifications';
  end if;
end;
$$;
reset role;
do $$
begin
  if (select read_at from public.dashboard_notification_inbox where id='00000000-0000-4000-8000-00000000b102') is not null then
    raise exception 'cross-account acknowledgement';
  end if;
  if not exists (select 1 from pg_trigger where tgrelid='public.investment_orders'::regclass
      and tgname='dashboard_investment_notification_capture' and not tgisinternal) then
    raise exception 'investment notification capture trigger missing';
  end if;
end;
$$;
rollback;
