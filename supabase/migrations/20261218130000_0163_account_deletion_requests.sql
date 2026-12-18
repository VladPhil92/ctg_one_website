-- Requests are reviewed before deleting accounts with financial or legal records.
create table public.account_deletion_requests (
  user_id uuid primary key,
  requested_at timestamptz not null default now(),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'approved', 'completed', 'rejected')),
  reviewed_at timestamptz
);
alter table public.account_deletion_requests enable row level security;
revoke all on public.account_deletion_requests from anon, authenticated;
grant select on public.account_deletion_requests to authenticated;
grant all on public.account_deletion_requests to service_role;
create policy account_deletion_request_owner_read on public.account_deletion_requests
  for select to authenticated using ((select auth.uid()) = user_id);
