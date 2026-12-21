-- F02B.5 read-only catalog/aggregate preflight; safe for an explicitly
-- identified environment. Not an activation gate or migration. No user rows.
with canonical(name,kind,owner_read) as (
  values ('wallet_accounts_v2','r',true),('wallet_intents_v2','r',true),
    ('wallet_journal_entries_v2','r',true),('wallet_journal_postings_v2','r',true),
    ('wallet_transaction_references_v2','r',true),('wallet_balance_compatibility_v2','v',true),
    ('wallet_ledger_activity_v2','v',true),('wallet_ledger_reconciliation_v2','v',true),
    ('wallet_ledger_reconciliation_health_v2','v',false)
), objects as (
  select e.*,c.oid,c.relkind,c.relrowsecurity,c.reloptions,
    coalesce(has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),false)
      or coalesce(has_any_column_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,REFERENCES'),false) anon_access,
    coalesce(has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),false)
      or coalesce(has_any_column_privilege('authenticated',c.oid,'INSERT,UPDATE,REFERENCES'),false) auth_write,
    coalesce(has_table_privilege('service_role',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),false)
      or coalesce(has_any_column_privilege('service_role',c.oid,'INSERT,UPDATE,REFERENCES'),false) service_write,
    coalesce(has_table_privilege('authenticated',c.oid,'SELECT'),false) auth_read,
    coalesce(has_table_privilege('service_role',c.oid,'SELECT'),false) service_read,
    (select jsonb_agg(jsonb_build_object('command',p.polcmd,'predicate',pg_get_expr(p.polqual,p.polrelid)))
      from pg_policy p where p.polrelid=c.oid) policies,
    not exists(select 1 from pg_policy p where p.polrelid=c.oid and p.polcmd<>'r') no_write_policy
  from canonical e left join pg_class c on c.oid=to_regclass('public.'||e.name)
), object_checks as (
  select *,coalesce(oid is not null and relkind::text=kind and not anon_access
    and not auth_write and not service_write and auth_read=owner_read and service_read
    and case when kind='r' then relrowsecurity and policies is not null and no_write_policy
      and not has_table_privilege('anon',oid,'MAINTAIN') and not has_table_privilege('authenticated',oid,'MAINTAIN')
      and not has_table_privilege('service_role',oid,'MAINTAIN')
      else 'security_invoker=true'=any(coalesce(reloptions,array[]::text[])) end,false) ok
  from objects
), routines(signature,server_exec) as (
  values ('public._wallet_ledger_balance_cents(uuid)',false),
    ('public._wallet_ledger_assert_balanced(uuid)',false),
    ('public.consume_wallet_cop_balance_server(uuid,bigint,text,text,text)',true)
), routine_checks as (
  select r.signature,coalesce(p.oid is not null and p.prosecdef
    and 'search_path=""'=any(coalesce(p.proconfig,array[]::text[]))
    and not has_function_privilege('anon',p.oid,'EXECUTE')
    and not has_function_privilege('authenticated',p.oid,'EXECUTE')
    and has_function_privilege('service_role',p.oid,'EXECUTE')=r.server_exec,false) ok
  from routines r left join pg_proc p on p.oid=to_regprocedure(r.signature)
), cache as (
  select c.relrowsecurity as rls,
    not exists(select 1 from pg_policy p where p.polrelid=c.oid and p.polcmd<>'r') no_write_policy,
    has_table_privilege('anon',c.oid,'SELECT') or has_any_column_privilege('anon',c.oid,'SELECT') anon_read,
    has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_any_column_privilege('authenticated',c.oid,'INSERT,UPDATE,REFERENCES') auth_write,
    has_table_privilege('anon',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_any_column_privilege('anon',c.oid,'INSERT,UPDATE,REFERENCES') anon_write,
    has_table_privilege('anon',c.oid,'MAINTAIN') anon_maintain,
    has_table_privilege('authenticated',c.oid,'MAINTAIN') auth_maintain,
    has_table_privilege('authenticated',c.oid,'SELECT') auth_read
  from pg_class c where c.oid=to_regclass('public.wallets')
), health as (
  select all_in_sync,drift_wallet_count=0 as no_drift,balance_authority='ctg_ledger_v2' as canonical_authority
    from public.wallet_ledger_reconciliation_health_v2
)
select jsonb_build_object(
  'contract','ctg-finance-preflight-v1',
  'canonicalObjectsPass',(select coalesce(bool_and(ok),false) from object_checks),
  'protectedRpcsPass',(select coalesce(bool_and(ok),false) from routine_checks),
  'cacheLeastPrivilege',(select coalesce(rls and no_write_policy and auth_read and not anon_read AND
    not auth_write and not anon_write and not anon_maintain and not auth_maintain,false) from cache),
  'cacheEvidence',(select to_jsonb(cache) from cache),
  'ledgerReconciled',(select coalesce(all_in_sync and no_drift and canonical_authority,false) from health),
  'sandboxSchemaAbsent',not exists(select 1 from pg_namespace where nspname='ctg_financial_test'),
  'objectChecks',(select jsonb_object_agg(name,ok) from object_checks),
  'routineChecks',(select jsonb_object_agg(signature,ok) from routine_checks),
  'operationalActivationAuthorized',false
) as evidence;
