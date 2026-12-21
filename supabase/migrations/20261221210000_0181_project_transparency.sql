-- Project transparency: published progress updates, moderated investor comments and
-- a curated impact board per offering. Non-financial: it never moves money, never
-- changes balances, contracts, entitlements or rewards.
-- All writes go through server routes using service_role after an application-level
-- authorization check (superadmin for publishing/moderation, authenticated user for
-- submitting a comment, which always starts PENDING). Browsers get read-only access to
-- published/approved rows only.

create table public.project_updates (
  id uuid primary key default gen_random_uuid(),
  offering_id text not null check (offering_id ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
  kind text not null default 'AVANCE' check (kind in ('AVANCE', 'HITO', 'FINANCIERO', 'IMPACTO')),
  title text not null check (char_length(btrim(title)) between 3 and 140),
  body text not null check (char_length(btrim(body)) between 10 and 4000),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'PUBLISHED', 'HIDDEN')),
  published_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_updates_published_has_date check (status <> 'PUBLISHED' or published_at is not null)
);
create index project_updates_offering_pub_idx on public.project_updates (offering_id, published_at desc) where status = 'PUBLISHED';

create table public.project_update_comments (
  id uuid primary key default gen_random_uuid(),
  update_id uuid not null references public.project_updates(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_label text not null check (char_length(author_label) between 1 and 60),
  body text not null check (char_length(btrim(body)) between 2 and 500),
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'HIDDEN')),
  moderated_by uuid,
  moderated_at timestamptz,
  created_at timestamptz not null default now()
);
create index project_update_comments_update_idx on public.project_update_comments (update_id, created_at) where status = 'APPROVED';
create index project_update_comments_queue_idx on public.project_update_comments (created_at) where status = 'PENDING';
create index project_update_comments_user_idx on public.project_update_comments (user_id, created_at desc);

-- Impact figures are typed in by a superadmin from verified operating records.
-- Nothing here is computed or inferred; an empty board must be shown as empty.
create table public.project_impact_metrics (
  id uuid primary key default gen_random_uuid(),
  offering_id text not null check (offering_id ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
  label text not null check (char_length(btrim(label)) between 3 and 80),
  value bigint not null check (value >= 0),
  unit text not null default '' check (char_length(unit) <= 24),
  as_of date not null default current_date,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'PUBLISHED', 'HIDDEN')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index project_impact_metrics_offering_idx on public.project_impact_metrics (offering_id) where status = 'PUBLISHED';

create or replace function private.project_transparency_touch()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  new.updated_at := now();
  if tg_table_name = 'project_updates' and new.status = 'PUBLISHED' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;
revoke all on function private.project_transparency_touch() from public, anon, authenticated, service_role;

create trigger project_updates_touch before update on public.project_updates
  for each row execute function private.project_transparency_touch();
create trigger project_impact_metrics_touch before update on public.project_impact_metrics
  for each row execute function private.project_transparency_touch();

alter table public.project_updates enable row level security;
alter table public.project_update_comments enable row level security;
alter table public.project_impact_metrics enable row level security;

revoke all on table public.project_updates, public.project_update_comments, public.project_impact_metrics
  from public, anon, authenticated, service_role;

-- Browsers: read published/approved rows only. No browser write grant exists.
grant select on public.project_updates, public.project_update_comments, public.project_impact_metrics to authenticated;
create policy project_updates_select_published on public.project_updates
  for select to authenticated using (status = 'PUBLISHED');
create policy project_update_comments_select_approved on public.project_update_comments
  for select to authenticated using (status = 'APPROVED' or (select auth.uid()) = user_id);
create policy project_impact_metrics_select_published on public.project_impact_metrics
  for select to authenticated using (status = 'PUBLISHED');

-- Server: no hard delete of updates, metrics or comments; hide instead.
grant select, insert, update on public.project_updates, public.project_update_comments, public.project_impact_metrics to service_role;

comment on table public.project_updates is 'Superadmin-published progress notes per offering. Informational only; not an offer, return forecast or financial promise.';
comment on table public.project_update_comments is 'Investor comments; always inserted PENDING and visible to others only after superadmin approval.';
comment on table public.project_impact_metrics is 'Manually curated, as-of-dated impact figures. Never derived from investor money.';
