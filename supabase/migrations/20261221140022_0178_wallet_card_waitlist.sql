-- Launch interest only; no card issuance, payment, balance or entitlement.
create table public.wallet_card_waitlist (
  user_id uuid primary key references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now()
);

alter table public.wallet_card_waitlist enable row level security;
revoke all on table public.wallet_card_waitlist from public, anon, authenticated;
grant select, delete on table public.wallet_card_waitlist to authenticated;
grant insert (user_id) on table public.wallet_card_waitlist to authenticated;
grant select on table public.wallet_card_waitlist to service_role;

create policy wallet_card_waitlist_select_own
  on public.wallet_card_waitlist for select to authenticated
  using ((select auth.uid()) = user_id);
create policy wallet_card_waitlist_insert_own
  on public.wallet_card_waitlist for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy wallet_card_waitlist_delete_own
  on public.wallet_card_waitlist for delete to authenticated
  using ((select auth.uid()) = user_id);

comment on table public.wallet_card_waitlist is
  'Opt-in to contact about physical CTG One cards; not a card application or purchase. Delete row to withdraw.';
