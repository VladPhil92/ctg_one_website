-- Behaviour proof for migration 0197 (administrative authority requires AAL2).
-- Disposable database only, after all migrations.
\set ON_ERROR_STOP on
begin;

-- SUPER_ADMIN is reserved for the platform owner, so two delegated roles cover
-- every helper: finance (admin + sales) and production (operator).
insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-000000000197', 'mfa-finance@example.test'),
  ('00000000-0000-0000-0000-000000000198', 'mfa-production@example.test');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-000000000197';
insert into public.investment_participant_profiles(user_id, investment_role) values
  ('00000000-0000-0000-0000-000000000197', 'FINANCE_ADMIN'),
  ('00000000-0000-0000-0000-000000000198', 'PRODUCTION_MANAGER')
on conflict (user_id) do update set investment_role = excluded.investment_role;

create or replace function pg_temp.expect_authority(p_expected boolean, p_label text)
returns void language plpgsql as $$
declare v boolean[];
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000197', true);
  v := array[
    public.is_admin(), public.is_investment_admin(),
    public.is_investment_sales_operator(), public.has_investment_permission('finance.manage')
  ];
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000198', true);
  v := v || public.is_investment_operator();
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000197', true);
  if v <> array_fill(p_expected, array[5]) then
    raise exception '%: expected %, got %', p_label, p_expected, v;
  end if;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000197', true);
set local role authenticated;

select set_config('request.jwt.claims', '{"aal":"aal1"}', true);
select pg_temp.expect_authority(false, 'password-only session');

select set_config('request.jwt.claims', '{}', true);
select pg_temp.expect_authority(false, 'missing assurance claim');

do $$
begin
  perform public.approve_deposit('00000000-0000-0000-0000-000000000000'::uuid, null);
  raise exception 'approve_deposit accepted a password-only admin';
exception when others then
  if sqlerrm <> 'not authorized' then raise; end if;
end $$;

select set_config('request.jwt.claims', '{"aal":"aal2"}', true);
select pg_temp.expect_authority(true, 'MFA session');

-- Trusted server wrappers run as service_role and verify the actor themselves.
-- Server wrappers are SECURITY DEFINER and call the helpers on the caller's behalf.
reset role;
create or replace function pg_temp.server_path_is_admin() returns boolean
language sql security definer as $$ select public.is_admin() $$;
set local role service_role;
select set_config('request.jwt.claims', '{}', true);
do $$
begin
  if not pg_temp.server_path_is_admin() then raise exception 'service_role server path lost admin authority'; end if;
end $$;

rollback;
\echo 'Admin MFA assurance contract passed'
