-- Administrative authority requires a second factor (AAL2).
--
-- The role helpers below are the single authorization source for privileged
-- RPCs and admin RLS policies. A browser/PostgREST caller (database role
-- `authenticated`) now holds administrative authority only when the session
-- completed MFA; a password-only token is treated as a regular user.
--
-- Trusted server paths call the *_server functions as `service_role` after the
-- application has already verified the actor, so they are unaffected. The
-- `role` setting is used because SECURITY DEFINER does not change it and the
-- server wrappers that impersonate an actor's claims do not change it either.

create or replace function private.admin_mfa_satisfied()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('role', true), '') <> 'authenticated'
      or coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

revoke all on function private.admin_mfa_satisfied() from public, anon, authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select private.admin_mfa_satisfied() and exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.is_investment_admin()
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select private.admin_mfa_satisfied() and exists (
    select 1 from public.investment_participant_profiles
    where user_id = auth.uid() and investment_role in ('SUPER_ADMIN', 'FINANCE_ADMIN')
  );
$$;

create or replace function public.is_investment_operator()
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select private.admin_mfa_satisfied() and exists (
    select 1 from public.investment_participant_profiles
    where user_id = auth.uid()
      and investment_role in ('SUPER_ADMIN', 'PRODUCTION_MANAGER', 'INVENTORY_MANAGER')
  );
$$;

create or replace function public.is_investment_sales_operator()
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select private.admin_mfa_satisfied() and exists (
    select 1 from public.investment_participant_profiles
    where user_id = auth.uid()
      and investment_role in ('SUPER_ADMIN', 'FINANCE_ADMIN', 'SALES_MANAGER')
  );
$$;

create or replace function public.has_investment_permission(p_permission text)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select private.admin_mfa_satisfied() and case public.get_investment_role()
    when 'SUPER_ADMIN' then true
    when 'FINANCE_ADMIN' then p_permission = any(array['ops.read','finance.read','finance.manage','finance.settle','funding.manage','audit.read'])
    when 'PRODUCTION_MANAGER' then p_permission = any(array['ops.read','production.manage','labels.manage','inventory.manage'])
    when 'INVENTORY_MANAGER' then p_permission = any(array['ops.read','inventory.manage','labels.read'])
    when 'SALES_MANAGER' then p_permission = any(array['ops.read','sales.manage','labels.read'])
    when 'AUDITOR' then p_permission = any(array['ops.read','finance.read','audit.read','labels.read'])
    else false
  end;
$$;
