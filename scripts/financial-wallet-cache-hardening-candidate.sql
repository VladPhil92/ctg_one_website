-- F02B.5 candidate only. Not a migration, never execute in production.
\set ON_ERROR_STOP on
begin;
do $guard$
begin
  if current_setting('ctg.financial_test_target',true) is distinct from 'local-ephemeral-supabase'
    or current_database()<>'postgres'
    or to_regclass('ctg_financial_test.holds') is null
    or to_regclass('ctg_financial_test.provider_statements') is null
    then raise exception 'FINANCIAL_TEST_TARGET_REQUIRED'; end if;
end $guard$;
-- The compatibility cache remains readable to authorized users via existing
-- RLS. No change to service_role, server RPCs, ledger rows or policies.
revoke select,insert,update,delete,truncate,references,trigger,maintain on table public.wallets from anon;
revoke insert,update,delete,truncate,references,trigger,maintain on table public.wallets from authenticated;
-- Make the existing owner/admin RLS read contract explicit on clean stacks
-- where the platform default ACL does not supply authenticated SELECT.
grant select on table public.wallets to authenticated;
commit;
