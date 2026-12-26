-- 0201: condiciones técnicas del concepto jurídico del 25-dic-2026 sobre la compra de acciones (APAGADO por defecto).
--  1) Colocación privada cerrada: solo compran personas invitadas una a una a cada oferta; máximo 99 destinatarios distintos por
--     sociedad receptora del pago (el abogado fija "menos de 100"). Quien fue invitado cuenta aunque se le retire la invitación.
--  2) Doble aprobación: un pago de 10 % o más del capital, o de 10 o más SMMLV, necesita dos superadmins distintos. El SMMLV
--     lo carga la administración (no se inventa); sin SMMLV cargado se exige doble aprobación a todo pago. Se puede desactivar
--     con motivo y queda auditado, porque el concepto la "recomienda".
--  3) Devolución: revertir una compra confirmada exige la referencia del reintegro bancario, su monto igual al pago y su fecha.
-- Ninguna oferta está habilitada, así que nada cambia para los inversores. No toca Saldo CTG.

create table public.share_invitations (
  offering_id text not null references public.share_offering_inventory(offering_id),
  user_id uuid not null references auth.users(id) on delete restrict,
  payment_entity text not null check (payment_entity in ('PISAO', 'CTG_SUITES', 'CTG_ONE_TECH')),
  active boolean not null default true,
  invited_by uuid references auth.users(id) on delete set null,
  invited_at timestamptz not null default now(),
  revoked_at timestamptz,
  note text check (note is null or char_length(note) <= 300),
  primary key (offering_id, user_id),
  check (active or revoked_at is not null)
);
create index share_invitations_entity_idx on public.share_invitations (payment_entity, user_id);

create table public.share_approval_policy (
  singleton boolean primary key default true check (singleton),
  smmlv_cop bigint check (smmlv_cop is null or smmlv_cop > 0),
  double_approval_enabled boolean not null default true,
  reason text check (reason is null or char_length(reason) <= 500),
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);
insert into public.share_approval_policy(singleton) values (true);

alter table public.share_purchases
  add column first_approved_by uuid references auth.users(id) on delete set null,
  add column first_approved_at timestamptz,
  add column first_approval_note text check (first_approval_note is null or char_length(first_approval_note) <= 500),
  add column refund_reference text check (refund_reference is null or char_length(refund_reference) between 6 and 80),
  add column refund_amount_cop bigint check (refund_amount_cop is null or refund_amount_cop > 0),
  add column refunded_at timestamptz,
  add constraint share_purchases_refund_complete check (
    (refund_reference is null and refund_amount_cop is null and refunded_at is null)
    or (refund_reference is not null and refund_amount_cop is not null and refunded_at is not null)),
  add constraint share_purchases_reversed_has_refund check (status <> 'REVERSED' or refund_reference is not null or confirmed_at is null);

alter table public.share_invitations enable row level security;
alter table public.share_approval_policy enable row level security;
revoke all on public.share_invitations, public.share_approval_policy from public, anon, authenticated, service_role;
grant select on public.share_invitations, public.share_approval_policy to service_role;

create or replace function public.share_purchases_guard_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.user_id <> old.user_id or new.offering_id <> old.offering_id or new.tenths <> old.tenths
     or new.price_per_percent_cop <> old.price_per_percent_cop or new.amount_cop <> old.amount_cop
     or new.payment_entity <> old.payment_entity or new.payment_reference <> old.payment_reference
     or new.risk_ack_at <> old.risk_ack_at
     or new.contract_version is distinct from old.contract_version or new.contract_sha256 is distinct from old.contract_sha256
     or new.contract_snapshot is distinct from old.contract_snapshot or new.contract_accepted_at is distinct from old.contract_accepted_at
     or (old.first_approved_by is not null and (new.first_approved_by is distinct from old.first_approved_by or new.first_approved_at is distinct from old.first_approved_at))
     or (old.refund_reference is not null and (new.refund_reference is distinct from old.refund_reference or new.refund_amount_cop is distinct from old.refund_amount_cop or new.refunded_at is distinct from old.refunded_at)) then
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

create or replace function public.create_share_purchase_server(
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
  -- Colocación privada cerrada: solo compra quien fue invitado de forma individual a esta oferta (concepto jurídico del 25-dic-2026).
  if not exists (select 1 from public.share_invitations i where i.offering_id = p_offering_id and i.user_id = p_user_id and i.active) then
    raise exception 'SHARE_NOT_INVITED';
  end if;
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

create function public.set_share_invitation_server(p_actor_user_id uuid, p_offering_id text, p_user_id uuid, p_invite boolean, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_inv public.share_offering_inventory; v_known boolean; v_count integer; v_row public.share_invitations;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_user_id is null or p_invite is null then raise exception 'SHARE_REQUEST_INVALID'; end if;
  select * into v_inv from public.share_offering_inventory where offering_id = p_offering_id;
  if not found then raise exception 'SHARE_OFFERING_NOT_FOUND'; end if;
  if not exists (select 1 from public.profiles p where p.id = p_user_id) then raise exception 'SHARE_USER_NOT_FOUND'; end if;
  perform pg_advisory_xact_lock(hashtextextended('share_invitations:' || v_inv.payment_entity, 0));
  select * into v_row from public.share_invitations where offering_id = p_offering_id and user_id = p_user_id for update;
  if p_invite then
    if v_row.user_id is null then
      select exists (select 1 from public.share_invitations i where i.payment_entity = v_inv.payment_entity and i.user_id = p_user_id) into v_known;
      if not v_known then
        select count(distinct i.user_id) into v_count from public.share_invitations i where i.payment_entity = v_inv.payment_entity;
        if v_count >= 99 then raise exception 'SHARE_INVITE_LIMIT'; end if;
      end if;
      insert into public.share_invitations(offering_id, user_id, payment_entity, invited_by, note)
      values (p_offering_id, p_user_id, v_inv.payment_entity, p_actor_user_id, left(btrim(coalesce(p_note, '')), 300));
    elsif not v_row.active then
      update public.share_invitations set active = true, revoked_at = null, invited_by = p_actor_user_id, invited_at = now(),
             note = left(btrim(coalesce(p_note, '')), 300) where offering_id = p_offering_id and user_id = p_user_id;
    end if;
  else
    if v_row.user_id is null then raise exception 'SHARE_INVITATION_NOT_FOUND'; end if;
    update public.share_invitations set active = false, revoked_at = coalesce(revoked_at, now()), note = left(btrim(coalesce(p_note, '')), 300)
    where offering_id = p_offering_id and user_id = p_user_id;
  end if;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, case when p_invite then 'invite_share_buyer' else 'revoke_share_invitation' end, 'share_invitations', p_user_id,
          jsonb_build_object('offering_id', p_offering_id, 'payment_entity', v_inv.payment_entity));
  select count(distinct i.user_id) into v_count from public.share_invitations i where i.payment_entity = v_inv.payment_entity;
  return jsonb_build_object('offeringId', p_offering_id, 'invited', p_invite, 'recipientsForEntity', v_count, 'limit', 99);
end $$;

create function public.set_share_approval_policy_server(p_actor_user_id uuid, p_smmlv_cop bigint, p_double_approval_enabled boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_double_approval_enabled is null or (p_smmlv_cop is not null and p_smmlv_cop <= 0) then raise exception 'SHARE_REQUEST_INVALID'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 10 then raise exception 'SHARE_REASON_REQUIRED'; end if;
  update public.share_approval_policy
  set smmlv_cop = p_smmlv_cop, double_approval_enabled = p_double_approval_enabled, reason = left(btrim(p_reason), 500),
      changed_by = p_actor_user_id, changed_at = now()
  where singleton;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'set_share_approval_policy', 'share_approval_policy', p_actor_user_id,
          jsonb_build_object('smmlv_cop', p_smmlv_cop, 'double_approval_enabled', p_double_approval_enabled, 'reason', btrim(p_reason)));
  return jsonb_build_object('smmlvCop', p_smmlv_cop, 'doubleApprovalEnabled', p_double_approval_enabled);
end $$;

-- Interno: ¿este pago necesita un segundo aprobador? Sin SMMLV cargado se exige siempre (falla cerrado).
create function public._share_requires_second_approval(p_amount_cop bigint, p_tenths integer)
returns boolean language sql stable set search_path = '' as $$
  select pol.double_approval_enabled
         and (p_tenths >= 100 or pol.smmlv_cop is null or p_amount_cop >= pol.smmlv_cop * 10)
  from public.share_approval_policy pol where pol.singleton
$$;

create or replace function public.confirm_share_purchase_payment_server(
  p_actor_user_id uuid, p_purchase_id uuid, p_received_amount_cop bigint, p_note text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.share_purchases; v_name text; v_second boolean;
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
  v_second := coalesce(public._share_requires_second_approval(v_row.amount_cop, v_row.tenths), true);
  if v_second then
    if v_row.first_approved_by is null then
      update public.share_purchases set first_approved_by = p_actor_user_id, first_approved_at = now(),
             first_approval_note = left(btrim(p_note), 500), updated_at = now() where id = v_row.id;
      insert into public.share_purchase_events(purchase_id, actor_user_id, actor_kind, event_type, from_status, to_status, detail)
      values (v_row.id, p_actor_user_id, 'ADMIN', 'FIRST_APPROVAL', 'PAYMENT_SUBMITTED', 'PAYMENT_SUBMITTED',
              jsonb_build_object('received_amount_cop', p_received_amount_cop, 'note', btrim(p_note)));
      insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
      values (p_actor_user_id, 'first_approve_share_purchase', 'share_purchases', v_row.id,
              jsonb_build_object('offering_id', v_row.offering_id, 'tenths', v_row.tenths, 'amount_cop', v_row.amount_cop));
      return jsonb_build_object('id', v_row.id, 'status', 'PAYMENT_SUBMITTED', 'awaitingSecondApproval', true, 'replayed', false);
    elsif v_row.first_approved_by = p_actor_user_id then
      raise exception 'SHARE_SECOND_APPROVER_REQUIRED';
    end if;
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
          jsonb_build_object('received_amount_cop', p_received_amount_cop, 'note', btrim(p_note),
                             'second_approval', v_second, 'first_approved_by', v_row.first_approved_by));
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'confirm_share_purchase_payment', 'share_purchases', v_row.id,
          jsonb_build_object('offering_id', v_row.offering_id, 'tenths', v_row.tenths, 'amount_cop', v_row.amount_cop,
                             'payment_reference', v_row.payment_reference, 'single_operator', not v_second));
  return jsonb_build_object('id', v_row.id, 'status', 'CONFIRMED', 'replayed', false);
end $$;

drop function public.close_share_purchase_server(uuid, uuid, text, text);
create function public.close_share_purchase_server(
  p_actor_user_id uuid, p_purchase_id uuid, p_action text, p_note text,
  p_refund_reference text default null, p_refund_amount_cop bigint default null, p_refunded_at timestamptz default null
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
  if p_action = 'REVERSE' then
    -- El reintegro sale de la cuenta de la sociedad a la cuenta de origen del comprador; aquí solo se deja su soporte.
    if length(btrim(coalesce(p_refund_reference, ''))) not between 6 and 80 or p_refund_amount_cop is null
       or p_refunded_at is null or p_refunded_at > now() + interval '5 minutes' then
      raise exception 'SHARE_REFUND_PROOF_REQUIRED';
    end if;
    if p_refund_amount_cop <> v_row.amount_cop then raise exception 'SHARE_REFUND_AMOUNT_MISMATCH'; end if;
  end if;
  update public.share_purchases set status = v_to, review_note = left(btrim(p_note), 500), updated_at = now(),
         refund_reference = case when p_action = 'REVERSE' then btrim(p_refund_reference) else refund_reference end,
         refund_amount_cop = case when p_action = 'REVERSE' then p_refund_amount_cop else refund_amount_cop end,
         refunded_at = case when p_action = 'REVERSE' then p_refunded_at else refunded_at end
  where id = v_row.id;
  if p_action = 'REVERSE' then
    select holder_name into v_name from public.share_register_entries where purchase_id = v_row.id and entry_type = 'ISSUE';
    insert into public.share_register_entries(purchase_id, offering_id, holder_user_id, holder_name, entry_type, tenths, contract_sha256, created_by)
    values (v_row.id, v_row.offering_id, v_row.user_id, coalesce(v_name, 'Sin nombre'), 'REVERSAL', v_row.tenths, v_row.contract_sha256, p_actor_user_id);
  end if;
  insert into public.share_purchase_events(purchase_id, actor_user_id, actor_kind, event_type, from_status, to_status, detail)
  values (v_row.id, p_actor_user_id, 'ADMIN', case p_action when 'REJECT' then 'REJECTED' else 'REVERSED' end, v_row.status, v_to,
          jsonb_build_object('note', btrim(p_note)) ||
          case when p_action = 'REVERSE' then jsonb_build_object('refund_reference', btrim(p_refund_reference), 'refund_amount_cop', p_refund_amount_cop) else '{}'::jsonb end);
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, case p_action when 'REJECT' then 'reject_share_purchase' else 'reverse_share_purchase' end,
          'share_purchases', v_row.id, jsonb_build_object('offering_id', v_row.offering_id, 'tenths', v_row.tenths, 'from_status', v_row.status));
  return jsonb_build_object('id', v_row.id, 'status', v_to, 'replayed', false);
end $$;

revoke all on function
  public.set_share_invitation_server(uuid, text, uuid, boolean, text),
  public.set_share_approval_policy_server(uuid, bigint, boolean, text),
  public._share_requires_second_approval(bigint, integer),
  public.confirm_share_purchase_payment_server(uuid, uuid, bigint, text),
  public.close_share_purchase_server(uuid, uuid, text, text, text, bigint, timestamptz),
  public.create_share_purchase_server(uuid, text, integer, text, text, text, text, text, text, text, timestamptz),
  public.share_purchases_guard_immutable()
from public, anon, authenticated;
grant execute on function
  public.set_share_invitation_server(uuid, text, uuid, boolean, text),
  public.set_share_approval_policy_server(uuid, bigint, boolean, text),
  public.confirm_share_purchase_payment_server(uuid, uuid, bigint, text),
  public.close_share_purchase_server(uuid, uuid, text, text, text, bigint, timestamptz),
  public.create_share_purchase_server(uuid, text, integer, text, text, text, text, text, text, text, timestamptz)
to service_role;
