-- CTG One: restore Admin System Health migration observability.
--
-- Migration 0144 moved get_system_migration_health() to service_role only, so the
-- System Health route (which calls it with the operator's session) could no longer
-- read it and every dependent check reported "degraded". This adds the same
-- server-only boundary pattern used by set_investment_user_role_server (0113):
-- the service-role caller must name the acting user, and PostgreSQL independently
-- re-validates that actor as SUPER_ADMIN before delegating to the reviewed
-- implementation. No data is modified and no browser-facing role gains access.
create or replace function public.get_system_migration_health_server(p_actor_user_id uuid)
returns table(
  latest_migration text,
  migration_0012_applied boolean,
  migration_0015_applied boolean,
  migration_0016_applied boolean,
  core_permission_guard_triggers integer,
  unintended_anon_security_definer_exec integer,
  unintended_authenticated_internal_exec integer
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._assert_investment_server_actor(p_actor_user_id, null, false, true);
  return query select * from public.get_system_migration_health();
end;
$$;

revoke all on function public.get_system_migration_health_server(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.get_system_migration_health_server(uuid) to service_role;

comment on function public.get_system_migration_health_server(uuid) is
  'Server-only System Health migration observability. Revalidates p_actor_user_id as SUPER_ADMIN in PostgreSQL before delegating to get_system_migration_health(). No PostgREST-facing role may execute it directly.';
