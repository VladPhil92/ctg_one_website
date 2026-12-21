-- Public addresses only. Private keys and seeds must remain with the custody provider.
-- Provisioning requires an independently verified custody record by an operator.
create table public.wallet_bitcoin_receive_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete restrict,
  address text not null unique,
  custody_provider text not null check (length(trim(custody_provider)) > 0),
  custody_reference text not null check (length(trim(custody_reference)) > 0),
  status text not null default 'quarantined' check (status in ('quarantined','active','revoked')),
  custody_verified_at timestamptz,
  created_at timestamptz not null default now(),
  check (status <> 'active' or custody_verified_at is not null),
  unique (custody_provider, custody_reference)
);
alter table public.wallet_bitcoin_receive_accounts enable row level security;
revoke all on public.wallet_bitcoin_receive_accounts from public, anon, authenticated;
grant select, insert, update, delete on public.wallet_bitcoin_receive_accounts to service_role;
comment on table public.wallet_bitcoin_receive_accounts is
  'Bitcoin mainnet custody addresses provisioned and verified out of band. Never store private keys here.';
