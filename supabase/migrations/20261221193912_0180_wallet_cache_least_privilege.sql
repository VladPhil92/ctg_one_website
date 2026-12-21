-- F02B.6: narrow only the legacy compatibility cache browser-role ACLs.
-- No balances, policy definitions, RPCs, service-role grants or operation gates
-- are changed. This migration is atomic and fails on unexpected catalog state.
do $wallet_cache_acl$
declare
  cache_oid oid := to_regclass('public.wallets');
  service_before boolean[];
  service_after boolean[];
  privileges text[] := array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'];
begin
  if cache_oid is null
    or not exists (select 1 from pg_class where oid=cache_oid and relkind='r' and relrowsecurity)
    or (select count(*) from pg_policy where polrelid=cache_oid) <> 1
    or not exists (select 1 from pg_policy where polrelid=cache_oid and polname='wallets_select' and polcmd='r' and polqual is not null)
    or exists (select 1 from pg_namespace where nspname='ctg_financial_test')
  then raise exception 'WALLET_CACHE_ACL_PRECONDITION_FAILED'; end if;

  -- Keep effective service privileges (including inherited privileges) intact.
  select array_agg(has_table_privilege('service_role',cache_oid,p) order by p)
    into service_before from unnest(privileges) as u(p);

  revoke select,insert,update,delete,truncate,references,trigger,maintain
    on table public.wallets from anon;
  revoke insert,update,delete,truncate,references,trigger,maintain
    on table public.wallets from authenticated;
  -- 0071 defines the owner/admin SELECT policy; make its table ACL explicit.
  -- Hosted and clean-stack default privileges differ; RLS remains mandatory.
  grant select on table public.wallets to authenticated;

  select array_agg(has_table_privilege('service_role',cache_oid,p) order by p)
    into service_after from unnest(privileges) as u(p);
  -- Do not silently change inherited, PUBLIC or column-specific grants.
  -- Any residual browser privilege aborts the entire transaction for review.
  if has_table_privilege('anon',cache_oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
    or has_any_column_privilege('anon',cache_oid,'SELECT,INSERT,UPDATE,REFERENCES')
    or has_table_privilege('authenticated',cache_oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
    or has_any_column_privilege('authenticated',cache_oid,'INSERT,UPDATE,REFERENCES')
    or not has_table_privilege('authenticated',cache_oid,'SELECT')
    or service_after is distinct from service_before
  then raise exception 'WALLET_CACHE_ACL_POSTCONDITION_FAILED'; end if;
end
$wallet_cache_acl$;
