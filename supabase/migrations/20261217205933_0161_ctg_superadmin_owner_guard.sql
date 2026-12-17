-- CTG One: bind the exclusive SUPER_ADMIN authority to the existing owner identity.
-- No account, balance, KYC record, or financial ledger is modified.
-- A fresh (unprovisioned) installation has no owner until a DBA explicitly binds it.
create schema if not exists private;

create table private.ctg_superadmin_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique
);
alter table private.ctg_superadmin_owner enable row level security;
revoke all on table private.ctg_superadmin_owner from public, anon, authenticated, service_role;

-- Abort on ambiguous ownership instead of silently choosing an account.
do $$
begin
  if (select count(*) from public.investment_participant_profiles where investment_role = 'SUPER_ADMIN') > 1 then
    raise exception 'CTG_SUPERADMIN_OWNER_AMBIGUOUS';
  end if;
  if exists (
    select 1 from public.investment_participant_profiles i
    left join public.profiles p on p.id = i.user_id
    where i.investment_role = 'SUPER_ADMIN' and p.role is distinct from 'admin'
  ) then
    raise exception 'CTG_SUPERADMIN_GLOBAL_ROLE_REQUIRED';
  end if;
end;
$$;

insert into private.ctg_superadmin_owner (singleton, user_id)
select true, user_id from public.investment_participant_profiles
where investment_role = 'SUPER_ADMIN';

-- Database-enforced singleton, independent of UI and RPC checks.
create unique index ctg_only_one_superadmin_idx
on public.investment_participant_profiles ((1))
where investment_role = 'SUPER_ADMIN';

create function private.ctg_guard_superadmin_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.investment_role = 'SUPER_ADMIN' and
       (new.investment_role is distinct from old.investment_role or new.user_id is distinct from old.user_id) then
      raise exception 'CTG_SUPERADMIN_OWNER_IMMUTABLE' using errcode = '42501';
    end if;
  end if;
  if new.investment_role = 'SUPER_ADMIN' and not exists (
    select 1 from private.ctg_superadmin_owner o
    where o.singleton and o.user_id = new.user_id
  ) then
    raise exception 'CTG_SUPERADMIN_OWNER_ONLY' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.ctg_guard_superadmin_owner() from public, anon, authenticated, service_role;

create trigger ctg_guard_superadmin_owner_trg
before insert or update of user_id, investment_role on public.investment_participant_profiles
for each row execute function private.ctg_guard_superadmin_owner();

-- Preserve the existing service-only gateway's ability to assign ordinary
-- operating roles, but never permit it to grant or revoke the owner authority.
create or replace function public.set_investment_user_role(p_user_id uuid, p_role text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_previous text;
  v_email text;
begin
  if auth.uid() is null or not public.is_admin()
     or public.get_investment_role() is distinct from 'SUPER_ADMIN'
     or not exists (select 1 from private.ctg_superadmin_owner o where o.singleton and o.user_id = auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('FINANCE_ADMIN','PRODUCTION_MANAGER','INVENTORY_MANAGER','SALES_MANAGER','AUDITOR','PARTICIPANT') then
    raise exception 'CTG_SUPERADMIN_ROLE_NOT_ASSIGNABLE' using errcode = '42501';
  end if;
  if exists (select 1 from private.ctg_superadmin_owner o where o.user_id = p_user_id) then
    raise exception 'CTG_SUPERADMIN_OWNER_IMMUTABLE' using errcode = '42501';
  end if;
  select email into v_email from public.profiles where id = p_user_id;
  if v_email is null then raise exception 'user not found'; end if;
  select investment_role into v_previous from public.investment_participant_profiles where user_id = p_user_id;
  insert into public.investment_participant_profiles(user_id,investment_role)
  values(p_user_id,p_role)
  on conflict(user_id) do update set investment_role=excluded.investment_role;
  insert into public.investment_audit_log(actor_id,action,entity,entity_id,previous_value,new_value)
  values(auth.uid(),'set_investment_user_role','investment_participant_profiles',p_user_id,
    jsonb_build_object('investment_role',coalesce(v_previous,'PARTICIPANT')),
    jsonb_build_object('investment_role',p_role,'email',v_email));
  return p_role;
end;
$$;

-- Keep the legacy function inaccessible even to the direct service-role client.
-- The existing SECURITY DEFINER set_investment_user_role_server gateway delegates
-- to it after revalidating the authenticated actor.
revoke all on function public.set_investment_user_role(uuid,text) from public, anon, authenticated, service_role;
