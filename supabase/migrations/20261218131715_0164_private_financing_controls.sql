-- Private, append-only administrative observations. These are not a financial ledger
-- and never authorize a loan, payment, or public offer.
create table public.private_financing_observations (
  id uuid primary key default gen_random_uuid(),
  equity_cop bigint not null check (equity_cop > 0 and equity_cop <= 9000000000000),
  reported_principal_cop bigint not null check (reported_principal_cop >= 0 and reported_principal_cop <= 9000000000000),
  creditor_count integer check (creditor_count between 0 and 1000000),
  obligation_count integer not null check (obligation_count between 0 and 1000000),
  check (creditor_count is null or creditor_count <= obligation_count),
  evidence_reference text check (char_length(evidence_reference) <= 500),
  observed_on date not null,
  recorded_at timestamptz not null default now(),
  recorded_by uuid references auth.users(id) on delete set null,
  source text not null check (source in ('admin_entry', 'owner_report')),
  review_status text not null default 'pending_legal_review' check (review_status = 'pending_legal_review')
);
alter table public.private_financing_observations enable row level security;
revoke all on public.private_financing_observations from public, anon, authenticated, service_role;
grant select, insert on public.private_financing_observations to service_role;
create index private_financing_observations_recorded_at_idx
  on public.private_financing_observations (recorded_at desc, id);
comment on table public.private_financing_observations is
  'Restricted administrative observations. No authorization to receive funds or execute contracts.';
