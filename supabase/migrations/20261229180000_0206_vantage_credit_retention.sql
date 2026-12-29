-- 0206: Crédito Vantage - retention of 1 year with automatic deletion, and consent v2.
--
-- Decision (Pablo, 2026-12-29): the platform keeps the request data for 1 year. The funds, when a credit is
-- approved, are received by the client directly in their pagaduría account (pension or salary payment); nothing
-- passes through Wallet / Saldo CTG.
--
--  * A request (with its consent snapshot, documents and e-mail intents) is deleted 1 year after it was created.
--  * Documents uploaded but never submitted (abandoned drafts) are deleted after 30 days: they would otherwise be
--    ID-card images kept with no request behind them.
--  * Facts stay append-only for every normal path. The guards allow a DELETE only inside the purge function (it sets
--    a transaction-local flag) AND only when the row is already past its retention. Nothing else can delete.
--  * Each upload owns its storage object (the path carries a random id), so deleting one application's file never
--    touches another's. A draft older than 30 days cannot be attached to a request (guard), so the sweep and a
--    late submission cannot cross.
--  * Files are removed from the private bucket by the worker BEFORE the rows are deleted; a failed file removal
--    keeps the row so the next run retries (no orphaned file without a row to find it).
--  * consent v2 replaces the disbursement and retention wording. v1 requests already stored keep their snapshot.

create or replace function private.vantage_credit_request_guard()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if tg_op = 'DELETE' then
    if coalesce(current_setting('app.vantage_purge', true), '') = 'on' and old.created_at < now() - interval '1 year' then
      return old;
    end if;
    raise exception 'vantage credit requests are append-only; cancel instead of deleting';
  end if;
  if new.user_id <> old.user_id or new.full_name <> old.full_name or new.profile_kind <> old.profile_kind or new.entity <> old.entity
     or new.appointed_by_contest is distinct from old.appointed_by_contest or new.has_other_credits <> old.has_other_credits
     or new.requested_amount_cop <> old.requested_amount_cop or new.contact_phone <> old.contact_phone
     or new.consent_sha256 <> old.consent_sha256 or new.consent_snapshot <> old.consent_snapshot
     or new.consent_version <> old.consent_version or new.accepted_at <> old.accepted_at or new.created_at <> old.created_at then
    raise exception 'vantage credit request facts are immutable';
  end if;
  if old.status in ('APPROVED', 'REJECTED', 'CANCELLED') and new.status <> old.status then
    raise exception 'vantage credit request is in a terminal state';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.vantage_credit_document_guard()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if tg_op = 'DELETE' then
    if old.request_id is null then return old; end if;
    if coalesce(current_setting('app.vantage_purge', true), '') = 'on'
       and exists (select 1 from public.vantage_credit_requests r where r.id = old.request_id and r.created_at < now() - interval '1 year') then
      return old;
    end if;
    raise exception 'submitted vantage documents are append-only';
  end if;
  if old.request_id is not null then raise exception 'submitted vantage documents are immutable'; end if;
  -- A draft older than its 30-day retention can no longer be submitted: the sweep may already be deleting its file.
  if new.request_id is not null and old.created_at < now() - interval '30 days' then
    raise exception 'VANTAGE_DOCUMENTS_REQUIRED';
  end if;
  if new.user_id <> old.user_id or new.kind <> old.kind or new.storage_path <> old.storage_path
     or new.sha256 <> old.sha256 or new.mime <> old.mime or new.size_bytes <> old.size_bytes or new.created_at <> old.created_at then
    raise exception 'vantage document facts are immutable';
  end if;
  return new;
end;
$$;

-- Documents past retention (service_role only): the worker deletes these files from the private bucket first.
create function public.vantage_credit_expired_documents_server(p_limit integer default 200)
returns table(id uuid, storage_path text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then raise exception 'p_limit must be between 1 and 500'; end if;
  return query
  select d.id, d.storage_path
  from public.vantage_credit_documents d
  left join public.vantage_credit_requests r on r.id = d.request_id
  where (d.request_id is not null and r.created_at < now() - interval '1 year')
     or (d.request_id is null and d.created_at < now() - interval '30 days')
  order by d.created_at, d.id
  limit p_limit;
end $$;

-- Deletes the given documents (only if still past retention) and then every request past retention that has no
-- document left. Returns the counts; it carries no personal data.
create function public.vantage_credit_purge_expired_server(p_document_ids uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_docs integer := 0; v_reqs integer := 0;
begin
  perform set_config('app.vantage_purge', 'on', true);
  delete from public.vantage_credit_documents d
   where d.id = any(coalesce(p_document_ids, '{}'))
     and ((d.request_id is null and d.created_at < now() - interval '30 days')
       or (d.request_id is not null and exists (
             select 1 from public.vantage_credit_requests r where r.id = d.request_id and r.created_at < now() - interval '1 year')));
  get diagnostics v_docs = row_count;
  delete from public.vantage_credit_requests r
   where r.created_at < now() - interval '1 year'
     and not exists (select 1 from public.vantage_credit_documents d where d.request_id = r.id);
  get diagnostics v_reqs = row_count;
  perform set_config('app.vantage_purge', 'off', true);
  return jsonb_build_object('documentsDeleted', v_docs, 'requestsDeleted', v_reqs);
end $$;

revoke all on function public.vantage_credit_expired_documents_server(integer) from public, anon, authenticated, service_role;
revoke all on function public.vantage_credit_purge_expired_server(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.vantage_credit_expired_documents_server(integer) to service_role;
grant execute on function public.vantage_credit_purge_expired_server(uuid[]) to service_role;

-- Consent v2 (text built by the server in src/lib/credit/vantage-consent.ts). Apply AFTER the code that sends v2 is deployed.
update public.vantage_credit_settings set consent_version = 'VANTAGE-CONSENT-v2', updated_at = now() where id;
alter table public.vantage_credit_settings alter column consent_version set default 'VANTAGE-CONSENT-v2';
