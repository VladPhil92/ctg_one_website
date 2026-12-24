-- 0198: fichas informativas de las ofertas de acciones administrables desde el superadmin (Fase D2).
-- Borrador y publicado por oferta, con historial append-only de lo que vieron los inversores.
-- No mueve dinero, no toca inventario ni compras. Lo no publicado sigue mostrándose como "Pendiente de publicar".

create table public.share_offering_profiles (
  offering_id text primary key references public.share_offering_inventory(offering_id),
  draft jsonb not null default '{}'::jsonb,
  published jsonb,
  version integer not null default 0 check (version >= 0),
  draft_updated_by uuid references auth.users(id),
  draft_updated_at timestamptz,
  published_by uuid references auth.users(id),
  published_at timestamptz,
  check (jsonb_typeof(draft) = 'object'),
  check (published is null or jsonb_typeof(published) = 'object'),
  check ((published is null) or (published_at is not null and version > 0))
);
insert into public.share_offering_profiles(offering_id) select offering_id from public.share_offering_inventory;

create table public.share_offering_profile_versions (
  id uuid primary key default gen_random_uuid(),
  offering_id text not null references public.share_offering_inventory(offering_id),
  version integer not null check (version > 0),
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  published_by uuid not null references auth.users(id),
  published_at timestamptz not null default now(),
  unique (offering_id, version)
);

create function public.share_offering_profile_versions_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'SHARE_PROFILE_VERSIONS_APPEND_ONLY';
end $$;
create trigger share_offering_profile_versions_no_update before update on public.share_offering_profile_versions
  for each row execute function public.share_offering_profile_versions_append_only();
create trigger share_offering_profile_versions_no_delete before delete on public.share_offering_profile_versions
  for each row execute function public.share_offering_profile_versions_append_only();

-- Validación de forma y de reglas de contenido. Dinero y cantidades son enteros; los enlaces de documentos solo HTTPS.
create function public._share_profile_is_valid(p jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  k text; d jsonb; s jsonb; f jsonb;
  v_date constant text := '^\d{4}-\d{2}-\d{2}$';
begin
  if p is null or jsonb_typeof(p) <> 'object' or octet_length(p::text) > 30000 then return false; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('issuerLegalName', 'stage', 'documents', 'valuation', 'sales', 'projection') then return false; end if;
  end loop;
  if p ? 'issuerLegalName' and p->'issuerLegalName' <> 'null'::jsonb then
    if jsonb_typeof(p->'issuerLegalName') <> 'string' or length(btrim(p->>'issuerLegalName')) not between 3 and 200 then return false; end if;
  end if;
  if p ? 'stage' and p->'stage' <> 'null'::jsonb then
    if jsonb_typeof(p->'stage') <> 'string' or (p->>'stage') not in ('OPERATING', 'NOT_DEPLOYED') then return false; end if;
  end if;
  if p ? 'documents' then
    if jsonb_typeof(p->'documents') <> 'array' or jsonb_array_length(p->'documents') > 20 then return false; end if;
    for d in select * from jsonb_array_elements(p->'documents') loop
      if jsonb_typeof(d) <> 'object' or jsonb_typeof(d->'label') <> 'string' or length(btrim(d->>'label')) not between 1 and 120
         or jsonb_typeof(d->'href') <> 'string' or (d->>'href') !~ '^https://[^[:space:]]+$' or length(d->>'href') > 500
         or jsonb_typeof(d->'asOf') <> 'string' or (d->>'asOf') !~ v_date then return false; end if;
    end loop;
  end if;
  if p ? 'valuation' and p->'valuation' <> 'null'::jsonb then
    d := p->'valuation';
    if jsonb_typeof(d) <> 'object' or jsonb_typeof(d->'amountCop') <> 'number' or (d->>'amountCop') !~ '^[1-9][0-9]{0,14}$'
       or jsonb_typeof(d->'basis') <> 'string' or length(btrim(d->>'basis')) not between 10 and 500
       or jsonb_typeof(d->'asOf') <> 'string' or (d->>'asOf') !~ v_date then return false; end if;
  end if;
  if p ? 'sales' then
    if jsonb_typeof(p->'sales') <> 'array' or jsonb_array_length(p->'sales') > 20 then return false; end if;
    for s in select * from jsonb_array_elements(p->'sales') loop
      if jsonb_typeof(s) <> 'object' or jsonb_typeof(s->'label') <> 'string' or length(btrim(s->>'label')) not between 1 and 120
         or jsonb_typeof(s->'value') <> 'string' or length(btrim(s->>'value')) not between 1 and 120
         or jsonb_typeof(s->'asOf') <> 'string' or (s->>'asOf') !~ v_date then return false; end if;
    end loop;
  end if;
  if p ? 'projection' and p->'projection' <> 'null'::jsonb then
    d := p->'projection';
    if jsonb_typeof(d) <> 'object' or jsonb_typeof(d->'assumptions') <> 'string' or length(btrim(d->>'assumptions')) not between 20 and 1000
       or jsonb_typeof(d->'asOf') <> 'string' or (d->>'asOf') !~ v_date
       or jsonb_typeof(d->'figures') <> 'array' or jsonb_array_length(d->'figures') > 12 then return false; end if;
    for f in select * from jsonb_array_elements(d->'figures') loop
      if jsonb_typeof(f) <> 'object' or jsonb_typeof(f->'label') <> 'string' or length(btrim(f->>'label')) not between 1 and 120
         or jsonb_typeof(f->'value') <> 'string' or length(btrim(f->>'value')) not between 1 and 120 then return false; end if;
    end loop;
  end if;
  -- Ventas solo para negocios en operación; proyecciones solo para proyectos no desplegados.
  if (p->'projection') is not null and p->'projection' <> 'null'::jsonb and coalesce(p->>'stage', '') <> 'NOT_DEPLOYED' then return false; end if;
  if jsonb_typeof(p->'sales') = 'array' and jsonb_array_length(p->'sales') > 0 and coalesce(p->>'stage', '') <> 'OPERATING' then return false; end if;
  return true;
end $$;

create function public.save_share_offering_profile_draft_server(p_actor_user_id uuid, p_offering_id text, p_draft jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if not public._share_profile_is_valid(p_draft) then raise exception 'SHARE_PROFILE_INVALID'; end if;
  update public.share_offering_profiles
  set draft = p_draft, draft_updated_by = p_actor_user_id, draft_updated_at = now()
  where offering_id = p_offering_id;
  if not found then raise exception 'SHARE_OFFERING_NOT_FOUND'; end if;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'save_share_offering_profile_draft', 'share_offering_profiles', gen_random_uuid(),
          jsonb_build_object('offering_id', p_offering_id));
  return jsonb_build_object('offeringId', p_offering_id, 'saved', true);
end $$;

create function public.publish_share_offering_profile_server(p_actor_user_id uuid, p_offering_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.share_offering_profiles%rowtype; v_version integer;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  select * into v_row from public.share_offering_profiles where offering_id = p_offering_id for update;
  if not found then raise exception 'SHARE_OFFERING_NOT_FOUND'; end if;
  if v_row.draft = '{}'::jsonb or not public._share_profile_is_valid(v_row.draft) then raise exception 'SHARE_PROFILE_INVALID'; end if;
  if v_row.published is not distinct from v_row.draft then raise exception 'SHARE_PROFILE_UNCHANGED'; end if;
  v_version := v_row.version + 1;
  update public.share_offering_profiles
  set published = v_row.draft, version = v_version, published_by = p_actor_user_id, published_at = now()
  where offering_id = p_offering_id;
  insert into public.share_offering_profile_versions(offering_id, version, content, published_by)
  values (p_offering_id, v_version, v_row.draft, p_actor_user_id);
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'publish_share_offering_profile', 'share_offering_profiles', gen_random_uuid(),
          jsonb_build_object('offering_id', p_offering_id, 'version', v_version));
  return jsonb_build_object('offeringId', p_offering_id, 'version', v_version);
end $$;

create function public.unpublish_share_offering_profile_server(p_actor_user_id uuid, p_offering_id text, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if length(btrim(coalesce(p_reason, ''))) < 10 then raise exception 'SHARE_REASON_REQUIRED'; end if;
  update public.share_offering_profiles set published = null
  where offering_id = p_offering_id and published is not null;
  if not found then raise exception 'SHARE_PROFILE_NOT_PUBLISHED'; end if;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'unpublish_share_offering_profile', 'share_offering_profiles', gen_random_uuid(),
          jsonb_build_object('offering_id', p_offering_id, 'reason', p_reason));
  return jsonb_build_object('offeringId', p_offering_id, 'published', false);
end $$;

alter table public.share_offering_profiles enable row level security;
alter table public.share_offering_profile_versions enable row level security;
revoke all on public.share_offering_profiles, public.share_offering_profile_versions from public, anon, authenticated, service_role;
grant select on public.share_offering_profiles, public.share_offering_profile_versions to service_role;
revoke all on function
  public.share_offering_profile_versions_append_only(),
  public._share_profile_is_valid(jsonb),
  public.save_share_offering_profile_draft_server(uuid, text, jsonb),
  public.publish_share_offering_profile_server(uuid, text),
  public.unpublish_share_offering_profile_server(uuid, text, text)
from public, anon, authenticated;
grant execute on function
  public.save_share_offering_profile_draft_server(uuid, text, jsonb),
  public.publish_share_offering_profile_server(uuid, text),
  public.unpublish_share_offering_profile_server(uuid, text, text)
to service_role;
