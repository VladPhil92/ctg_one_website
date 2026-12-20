-- Isolated CI fixture only: the existing CTG One production database already
-- grants authenticated SELECT on these investment tables, created under older
-- Supabase auto-exposure defaults. A fresh local stack no longer auto-grants.
-- Reproduce only the columns used by the history and portfolio endpoints. Never run against production.
-- RLS policies remain intact; no write, anon, service-role or default grants change.
do $$
begin
  if not (
    select count(*) = 3 and bool_and(c.relrowsecurity)
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in
      ('investment_ledger_entries', 'investment_funding_allocations', 'investment_production_lots')
  ) then
    raise exception 'History fixture requires RLS enabled on all three investment tables';
  end if;
end;
$$;

grant select (id, participant_user_id, entry_type, amount_cents, created_at, lot_id, allocation_id)
  on public.investment_ledger_entries to authenticated;
grant select (id, participant_user_id, is_ctg_internal, capital_committed_cents, created_at, lot_id)
  on public.investment_funding_allocations to authenticated;
grant select (id, beer_style, code) on public.investment_production_lots to authenticated;
notify pgrst, 'reload schema';
