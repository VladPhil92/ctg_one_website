-- 0197: compra de acciones (Fase C) — contrato de compraventa versionado con aceptación electrónica y
-- registro append-only de la participación confirmada.
--
-- APAGADO: no hay versión de contrato aprobada (share_contract_settings.approved_contract_version = null), así que
-- ninguna compra nueva puede crearse. El texto del contrato es un borrador que el abogado debe completar y aprobar;
-- mientras queden datos de hecho pendientes la aplicación no lo genera. Todo acceso es de servidor (service_role).
-- El registro de participación es una constancia operativa de la plataforma: NO reemplaza el libro oficial de
-- accionistas de la sociedad, que formaliza la titularidad.

create table public.share_contract_settings (
  singleton boolean primary key default true check (singleton),
  approved_contract_version text check (approved_contract_version is null or char_length(approved_contract_version) between 1 and 60),
  reason text check (reason is null or char_length(reason) <= 500),
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now(),
  check (approved_contract_version is null or char_length(btrim(coalesce(reason, ''))) >= 10)
);
insert into public.share_contract_settings(singleton) values (true);

alter table public.share_purchases
  add column contract_version text,
  add column contract_sha256 text check (contract_sha256 is null or contract_sha256 ~ '^[0-9a-f]{64}$'),
  add column contract_snapshot text check (contract_snapshot is null or char_length(contract_snapshot) between 200 and 60000),
  add column contract_accepted_at timestamptz,
  add constraint share_purchases_contract_complete check (
    (contract_version is null and contract_sha256 is null and contract_snapshot is null and contract_accepted_at is null)
    or (contract_version is not null and contract_sha256 is not null and contract_snapshot is not null and contract_accepted_at is not null));

-- Constancia de la participación: una entrada ISSUE al confirmar el pago y una REVERSAL si se revierte. Append-only.
create table public.share_register_entries (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.share_purchases(id) on delete restrict,
  offering_id text not null references public.share_offering_inventory(offering_id),
  holder_user_id uuid references auth.users(id) on delete set null,
  holder_name text not null check (char_length(btrim(holder_name)) between 1 and 200),
  entry_type text not null check (entry_type in ('ISSUE', 'REVERSAL')),
  tenths integer not null check (tenths >= 1),
  contract_sha256 text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (purchase_id, entry_type)
);
create index share_register_entries_offering_idx on public.share_register_entries (offering_id, created_at);

create function public.share_register_entries_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- La única modificación permitida es anonimizar al titular al cerrar la cuenta (ON DELETE SET NULL).
  if tg_op = 'UPDATE' and old.holder_user_id is not null and new.holder_user_id is null
     and new.id = old.id and new.purchase_id = old.purchase_id and new.offering_id = old.offering_id
     and new.holder_name = old.holder_name and new.entry_type = old.entry_type and new.tenths = old.tenths
     and new.contract_sha256 is not distinct from old.contract_sha256 and new.created_at = old.created_at then
    return new;
  end if;
  raise exception 'SHARE_REGISTER_APPEND_ONLY';
end $$;
create trigger share_register_entries_no_update before update on public.share_register_entries
  for each row execute function public.share_register_entries_append_only();
create trigger share_register_entries_no_delete before delete on public.share_register_entries
  for each row execute function public.share_register_entries_append_only();

alter table public.share_contract_settings enable row level security;
alter table public.share_register_entries enable row level security;
revoke all on public.share_contract_settings, public.share_register_entries from public, anon, authenticated, service_role;
grant select on public.share_contract_settings, public.share_register_entries to service_role;

-- Los hechos contractuales aceptados no se reescriben.
create or replace function public.share_purchases_guard_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.user_id <> old.user_id or new.offering_id <> old.offering_id or new.tenths <> old.tenths
     or new.price_per_percent_cop <> old.price_per_percent_cop or new.amount_cop <> old.amount_cop
     or new.payment_entity <> old.payment_entity or new.payment_reference <> old.payment_reference
     or new.risk_ack_at <> old.risk_ack_at
     or new.contract_version is distinct from old.contract_version or new.contract_sha256 is distinct from old.contract_sha256
     or new.contract_snapshot is distinct from old.contract_snapshot or new.contract_accepted_at is distinct from old.contract_accepted_at then
    raise exception 'SHARE_PURCHASE_FACTS_IMMUTABLE';
  end if;
  if old.status in ('REJECTED', 'EXPIRED', 'REVERSED') and new.status <> old.status then
    raise exception 'SHARE_PURCHASE_TERMINAL_STATE';
  end if;
  if old.status = 'CONFIRMED' and new.status not in ('CONFIRMED', 'REVERSED') then
    raise exception 'SHARE_PURCHASE_TERMINAL_STATE';
  end if;
  return new;
end $$;

create function public.set_share_contract_settings_server(p_actor_user_id uuid, p_approved_contract_version text, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if nullif(btrim(coalesce(p_approved_contract_version, '')), '') is not null and length(btrim(coalesce(p_reason, ''))) < 10 then
    raise exception 'SHARE_REASON_REQUIRED';
  end if;
  update public.share_contract_settings
  set approved_contract_version = nullif(btrim(coalesce(p_approved_contract_version, '')), ''),
      reason = nullif(btrim(coalesce(p_reason, '')), ''), changed_by = p_actor_user_id, changed_at = now()
  where singleton;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'set_share_contract_settings', 'share_contract_settings', '00000000-0000-0000-0000-000000000197'::uuid,
          jsonb_build_object('approved_contract_version', p_approved_contract_version, 'reason', p_reason));
  return jsonb_build_object('approvedContractVersion', nullif(btrim(coalesce(p_approved_contract_version, '')), ''));
end $$;

-- La reserva ahora exige aceptar un contrato de la versión aprobada, con su hash y hora reciente (fijados por el servidor).
drop function public.create_share_purchase_server(uuid, text, integer, text, text, text, text);
create function public.create_share_purchase_server(
  p_user_id uuid, p_offering_id text, p_tenths integer, p_idempotency_key text,
  p_payment_reference text, p_risk_ack_version text, p_risk_ack_ip text,
  p_contract_version text, p_contract_sha256 text, p_contract_snapshot text, p_accepted_at timestamptz
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_inv public.share_offering_inventory;
  v_dest public.share_payment_destinations;
  v_settings public.share_contract_settings;
  v_existing public.share_purchases;
  v_row public.share_purchases;
  v_open integer;
begin
  if p_user_id is null or not exists (select 1 from public.profiles p where p.id = p_user_id and p.kyc_status = 'verified') then
    raise exception 'SHARE_KYC_REQUIRED';
  end if;
  if p_idempotency_key is null or char_length(p_idempotency_key) not between 8 and 100 then raise exception 'SHARE_IDEMPOTENCY_REQUIRED'; end if;
  if p_payment_reference !~ '^ACC-[A-Z0-9]{8}$' or coalesce(char_length(p_risk_ack_version), 0) = 0 then raise exception 'SHARE_REQUEST_INVALID'; end if;
  if p_tenths is null or p_tenths < 1 then raise exception 'SHARE_REQUEST_INVALID'; end if;

  perform pg_advisory_xact_lock(hashtextextended('share_purchase_user:' || p_user_id::text, 0));
  select * into v_existing from public.share_purchases where user_id = p_user_id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('id', v_existing.id, 'status', v_existing.status, 'paymentReference', v_existing.payment_reference,
                              'expiresAt', v_existing.expires_at, 'replayed', true);
  end if;

  select * into v_settings from public.share_contract_settings where singleton;
  if v_settings.approved_contract_version is null or v_settings.approved_contract_version is distinct from p_contract_version then
    raise exception 'SHARE_CONTRACT_NOT_APPROVED';
  end if;
  if p_contract_sha256 is null or p_contract_sha256 !~ '^[0-9a-f]{64}$' or p_contract_snapshot is null
     or char_length(p_contract_snapshot) not between 200 and 60000 or p_accepted_at is null
     or abs(extract(epoch from (now() - p_accepted_at))) > 120 then
    raise exception 'SHARE_ACCEPTANCE_INVALID';
  end if;

  select * into v_inv from public.share_offering_inventory where offering_id = p_offering_id for update;
  if not found then raise exception 'SHARE_OFFERING_NOT_FOUND'; end if;
  if not v_inv.enabled then raise exception 'SHARE_DISABLED'; end if;
  select * into v_dest from public.share_payment_destinations where payment_entity = v_inv.payment_entity;
  if not coalesce(v_dest.enabled, false) then raise exception 'SHARE_DISABLED'; end if;

  perform public.expire_stale_share_purchases_server();
  select count(*) into v_open from public.share_purchases where user_id = p_user_id and status in ('AWAITING_PAYMENT', 'PAYMENT_SUBMITTED');
  if v_open >= 3 then raise exception 'SHARE_OPEN_LIMIT'; end if;
  if p_tenths > v_inv.max_tenths - public._share_committed_tenths(p_offering_id) then raise exception 'SHARE_NOT_AVAILABLE'; end if;

  insert into public.share_purchases(user_id, offering_id, tenths, price_per_percent_cop, amount_cop, payment_entity,
    payment_reference, risk_ack_version, risk_ack_ip, expires_at, idempotency_key,
    contract_version, contract_sha256, contract_snapshot, contract_accepted_at)
  values (p_user_id, p_offering_id, p_tenths, v_inv.price_per_percent_cop, v_inv.price_per_percent_cop * p_tenths / 10,
    v_inv.payment_entity, p_payment_reference, p_risk_ack_version, left(p_risk_ack_ip, 64), now() + interval '48 hours', p_idempotency_key,
    p_contract_version, p_contract_sha256, p_contract_snapshot, p_accepted_at)
  returning * into v_row;
  insert into public.share_purchase_events(purchase_id, actor_user_id, actor_kind, event_type, to_status, detail)
  values (v_row.id, p_user_id, 'USER', 'RESERVED', 'AWAITING_PAYMENT',
          jsonb_build_object('offering_id', p_offering_id, 'tenths', p_tenths, 'amount_cop', v_row.amount_cop,
                             'risk_ack_version', p_risk_ack_version, 'contract_version', p_contract_version, 'contract_sha256', p_contract_sha256));
  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'paymentReference', v_row.payment_reference,
                            'expiresAt', v_row.expires_at, 'replayed', false);
end $$;

-- Confirmar el pago deja constancia en el registro (misma transacción).
create or replace function public.confirm_share_purchase_payment_server(
  p_actor_user_id uuid, p_purchase_id uuid, p_received_amount_cop bigint, p_note text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.share_purchases; v_name text;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'SHARE_NOTE_REQUIRED'; end if;
  select * into v_row from public.share_purchases where id = p_purchase_id for update;
  if not found then raise exception 'SHARE_NOT_FOUND'; end if;
  if v_row.status = 'CONFIRMED' then return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'replayed', true); end if;
  if v_row.status <> 'PAYMENT_SUBMITTED' then raise exception 'SHARE_STATE_INVALID'; end if;
  if v_row.contract_sha256 is null then raise exception 'SHARE_CONTRACT_REQUIRED'; end if;
  if p_received_amount_cop is distinct from v_row.amount_cop then
    insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
    values (p_actor_user_id, 'share_purchase_amount_mismatch', 'share_purchases', v_row.id,
            jsonb_build_object('expected_cop', v_row.amount_cop, 'declared_cop', p_received_amount_cop));
    raise exception 'SHARE_AMOUNT_MISMATCH';
  end if;
  update public.share_purchases
  set status = 'CONFIRMED', received_amount_cop = p_received_amount_cop, confirmed_by = p_actor_user_id,
      confirmed_at = now(), review_note = left(btrim(p_note), 500), updated_at = now()
  where id = v_row.id;
  select coalesce(nullif(btrim(full_name), ''), email, 'Sin nombre') into v_name from public.profiles where id = v_row.user_id;
  insert into public.share_register_entries(purchase_id, offering_id, holder_user_id, holder_name, entry_type, tenths, contract_sha256, created_by)
  values (v_row.id, v_row.offering_id, v_row.user_id, coalesce(v_name, 'Sin nombre'), 'ISSUE', v_row.tenths, v_row.contract_sha256, p_actor_user_id);
  insert into public.share_purchase_events(purchase_id, actor_user_id, actor_kind, event_type, from_status, to_status, detail)
  values (v_row.id, p_actor_user_id, 'ADMIN', 'PAYMENT_CONFIRMED', 'PAYMENT_SUBMITTED', 'CONFIRMED',
          jsonb_build_object('received_amount_cop', p_received_amount_cop, 'note', btrim(p_note)));
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'confirm_share_purchase_payment', 'share_purchases', v_row.id,
          jsonb_build_object('offering_id', v_row.offering_id, 'tenths', v_row.tenths, 'amount_cop', v_row.amount_cop,
                             'payment_reference', v_row.payment_reference, 'single_operator', true));
  return jsonb_build_object('id', v_row.id, 'status', 'CONFIRMED', 'replayed', false);
end $$;

create or replace function public.close_share_purchase_server(
  p_actor_user_id uuid, p_purchase_id uuid, p_action text, p_note text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.share_purchases; v_to text; v_name text;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_action not in ('REJECT', 'REVERSE') then raise exception 'SHARE_REQUEST_INVALID'; end if;
  if length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'SHARE_NOTE_REQUIRED'; end if;
  select * into v_row from public.share_purchases where id = p_purchase_id for update;
  if not found then raise exception 'SHARE_NOT_FOUND'; end if;
  v_to := case p_action when 'REJECT' then 'REJECTED' else 'REVERSED' end;
  if v_row.status = v_to then return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'replayed', true); end if;
  if (p_action = 'REJECT' and v_row.status not in ('AWAITING_PAYMENT', 'PAYMENT_SUBMITTED'))
     or (p_action = 'REVERSE' and v_row.status <> 'CONFIRMED') then
    raise exception 'SHARE_STATE_INVALID';
  end if;
  update public.share_purchases set status = v_to, review_note = left(btrim(p_note), 500), updated_at = now() where id = v_row.id;
  if p_action = 'REVERSE' then
    select holder_name into v_name from public.share_register_entries where purchase_id = v_row.id and entry_type = 'ISSUE';
    insert into public.share_register_entries(purchase_id, offering_id, holder_user_id, holder_name, entry_type, tenths, contract_sha256, created_by)
    values (v_row.id, v_row.offering_id, v_row.user_id, coalesce(v_name, 'Sin nombre'), 'REVERSAL', v_row.tenths, v_row.contract_sha256, p_actor_user_id);
  end if;
  insert into public.share_purchase_events(purchase_id, actor_user_id, actor_kind, event_type, from_status, to_status, detail)
  values (v_row.id, p_actor_user_id, 'ADMIN', case p_action when 'REJECT' then 'REJECTED' else 'REVERSED' end, v_row.status, v_to,
          jsonb_build_object('note', btrim(p_note)));
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, case p_action when 'REJECT' then 'reject_share_purchase' else 'reverse_share_purchase' end,
          'share_purchases', v_row.id, jsonb_build_object('offering_id', v_row.offering_id, 'tenths', v_row.tenths, 'from_status', v_row.status));
  return jsonb_build_object('id', v_row.id, 'status', v_to, 'replayed', false);
end $$;

revoke all on function
  public.set_share_contract_settings_server(uuid, text, text),
  public.create_share_purchase_server(uuid, text, integer, text, text, text, text, text, text, text, timestamptz),
  public.share_register_entries_append_only()
from public, anon, authenticated;
grant execute on function
  public.set_share_contract_settings_server(uuid, text, text),
  public.create_share_purchase_server(uuid, text, integer, text, text, text, text, text, text, text, timestamptz)
to service_role;
