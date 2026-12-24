-- 0195: compra de acciones (Fase B) — inventario del porcentaje, reserva de 48 h, pago por sociedad,
-- comprobante y confirmación del SUPER_ADMIN con reverso.
--
-- Independiente de la billetera: NO escribe en el libro mayor de Saldo CTG. El pago se hace por fuera de la
-- plataforma a la sociedad receptora y solo un SUPER_ADMIN, que declara el monto recibido en su banco, lo confirma.
-- APAGADO por defecto: cada oferta arranca con enabled = false y no hay destino de pago configurado.
-- Todo acceso es de servidor (service_role). El precio y el máximo se leen de aquí, nunca del navegador.

create table public.share_offering_inventory (
  offering_id text primary key check (offering_id ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
  max_tenths integer not null check (max_tenths between 1 and 1000),
  price_per_percent_cop bigint not null check (price_per_percent_cop > 0),
  payment_entity text not null check (payment_entity in ('PISAO', 'CTG_SUITES', 'CTG_ONE_TECH')),
  enabled boolean not null default false,
  reason text check (reason is null or char_length(reason) <= 500),
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now(),
  -- 1 décima de % debe valer un número entero de pesos.
  check ((price_per_percent_cop % 10) = 0),
  check (not enabled or char_length(btrim(coalesce(reason, ''))) >= 10)
);
-- Topes comerciales vigentes (espejo de src/lib/investment/share-offerings.ts; un test los compara).
insert into public.share_offering_inventory(offering_id, max_tenths, price_per_percent_cop, payment_entity) values
  ('pisao-mall-plaza', 300, 4600000, 'PISAO'),
  ('pisao-bocagrande', 500, 4850000, 'PISAO'),
  ('ctg-pub-sincelejo', 500, 3500000, 'PISAO'),
  ('ctg-suites-floridablanca', 300, 4600000, 'CTG_SUITES'),
  ('worldmakers', 200, 10800000, 'CTG_ONE_TECH'),
  ('big-day-tota', 500, 5300000, 'CTG_SUITES');

create table public.share_payment_destinations (
  payment_entity text primary key check (payment_entity in ('PISAO', 'CTG_SUITES', 'CTG_ONE_TECH')),
  display_name text not null check (char_length(display_name) between 3 and 120),
  instructions text check (instructions is null or char_length(instructions) between 10 and 600),
  uses_pisao_qr boolean not null default false,
  enabled boolean not null default false,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now(),
  check (uses_pisao_qr = false or payment_entity = 'PISAO'),
  check (not enabled or uses_pisao_qr or instructions is not null)
);
insert into public.share_payment_destinations(payment_entity, display_name) values
  ('PISAO', 'Grupo PISÁO Food & Drinks S.A.S.'),
  ('CTG_SUITES', 'CTG Suites S.A.S.'),
  ('CTG_ONE_TECH', 'CTG One Technology S.A.S.');

create table public.share_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  offering_id text not null references public.share_offering_inventory(offering_id),
  tenths integer not null check (tenths >= 1),
  price_per_percent_cop bigint not null check (price_per_percent_cop > 0),
  amount_cop bigint not null check (amount_cop > 0),
  payment_entity text not null check (payment_entity in ('PISAO', 'CTG_SUITES', 'CTG_ONE_TECH')),
  status text not null default 'AWAITING_PAYMENT'
    check (status in ('AWAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'CONFIRMED', 'REJECTED', 'EXPIRED', 'REVERSED')),
  payment_reference text not null unique check (payment_reference ~ '^ACC-[A-Z0-9]{8}$'),
  risk_ack_version text not null check (char_length(risk_ack_version) between 1 and 40),
  risk_ack_at timestamptz not null default now(),
  risk_ack_ip text check (risk_ack_ip is null or char_length(risk_ack_ip) <= 64),
  expires_at timestamptz not null,
  proof_storage_path text,
  proof_sha256 text check (proof_sha256 is null or proof_sha256 ~ '^[0-9a-f]{64}$'),
  proof_mime text,
  proof_original_name text check (proof_original_name is null or char_length(proof_original_name) <= 180),
  proof_submitted_at timestamptz,
  received_amount_cop bigint check (received_amount_cop is null or received_amount_cop > 0),
  confirmed_by uuid references auth.users(id) on delete set null,
  confirmed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 500),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key),
  check (amount_cop * 10 = price_per_percent_cop * tenths),
  check (status not in ('PAYMENT_SUBMITTED', 'CONFIRMED') or proof_storage_path is not null),
  check (status <> 'CONFIRMED' or (received_amount_cop = amount_cop and confirmed_at is not null))
);
create unique index share_purchases_proof_sha256_unique on public.share_purchases (proof_sha256) where proof_sha256 is not null;
create index share_purchases_user_idx on public.share_purchases (user_id, created_at desc);
create index share_purchases_queue_idx on public.share_purchases (status, created_at desc);
create index share_purchases_holds_idx on public.share_purchases (offering_id) where status in ('AWAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'CONFIRMED');

create table public.share_purchase_events (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.share_purchases(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_kind text not null check (actor_kind in ('USER', 'ADMIN', 'SYSTEM')),
  event_type text not null check (char_length(event_type) between 3 and 60),
  from_status text,
  to_status text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index share_purchase_events_purchase_idx on public.share_purchase_events (purchase_id, created_at);

create function public.share_purchase_events_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'SHARE_PURCHASE_EVENTS_APPEND_ONLY';
end $$;
create trigger share_purchase_events_no_update before update on public.share_purchase_events
  for each row execute function public.share_purchase_events_append_only();
create trigger share_purchase_events_no_delete before delete on public.share_purchase_events
  for each row execute function public.share_purchase_events_append_only();

-- Los hechos de la compra no se reescriben; los estados finales no cambian (el reverso es la única salida de CONFIRMED).
create function public.share_purchases_guard_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.user_id <> old.user_id or new.offering_id <> old.offering_id or new.tenths <> old.tenths
     or new.price_per_percent_cop <> old.price_per_percent_cop or new.amount_cop <> old.amount_cop
     or new.payment_entity <> old.payment_entity or new.payment_reference <> old.payment_reference
     or new.risk_ack_at <> old.risk_ack_at then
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
create trigger share_purchases_guard_immutable before update on public.share_purchases
  for each row execute function public.share_purchases_guard_immutable();

alter table public.share_offering_inventory enable row level security;
alter table public.share_payment_destinations enable row level security;
alter table public.share_purchases enable row level security;
alter table public.share_purchase_events enable row level security;
revoke all on public.share_offering_inventory, public.share_payment_destinations, public.share_purchases, public.share_purchase_events
  from public, anon, authenticated, service_role;
grant select on public.share_offering_inventory, public.share_payment_destinations, public.share_purchases, public.share_purchase_events to service_role;

comment on table public.share_purchases is
  'Compra de acciones con pago externo a la sociedad receptora. Independiente de Saldo CTG: no escribe en el libro mayor.';

create function public._share_committed_tenths(p_offering text)
returns integer language sql stable set search_path = '' as $$
  select coalesce(sum(tenths), 0)::integer from public.share_purchases
  where offering_id = p_offering and status in ('AWAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'CONFIRMED');
$$;

create function public.expire_stale_share_purchases_server()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer := 0; v_row record;
begin
  for v_row in
    select id from public.share_purchases where status = 'AWAITING_PAYMENT' and expires_at < now() for update skip locked
  loop
    update public.share_purchases set status = 'EXPIRED', updated_at = now() where id = v_row.id;
    insert into public.share_purchase_events(purchase_id, actor_kind, event_type, from_status, to_status)
    values (v_row.id, 'SYSTEM', 'EXPIRED', 'AWAITING_PAYMENT', 'EXPIRED');
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- Disponibilidad por oferta: máximo, confirmado, reservado (pendiente de pago o de validación) y libre.
create function public.share_offering_availability_server()
returns table(offering_id text, max_tenths integer, confirmed_tenths integer, reserved_tenths integer, available_tenths integer,
              price_per_percent_cop bigint, payment_entity text, enabled boolean, destination_ready boolean)
language plpgsql security definer set search_path = '' as $$
begin
  perform public.expire_stale_share_purchases_server();
  return query
  select i.offering_id, i.max_tenths,
    coalesce((select sum(p.tenths) from public.share_purchases p where p.offering_id = i.offering_id and p.status = 'CONFIRMED'), 0)::integer,
    coalesce((select sum(p.tenths) from public.share_purchases p where p.offering_id = i.offering_id and p.status in ('AWAITING_PAYMENT', 'PAYMENT_SUBMITTED')), 0)::integer,
    greatest(i.max_tenths - public._share_committed_tenths(i.offering_id), 0),
    i.price_per_percent_cop, i.payment_entity, i.enabled,
    coalesce((select d.enabled from public.share_payment_destinations d where d.payment_entity = i.payment_entity), false)
  from public.share_offering_inventory i order by i.offering_id;
end $$;

create function public.set_share_offering_enabled_server(p_actor_user_id uuid, p_offering_id text, p_enabled boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_enabled and length(btrim(coalesce(p_reason, ''))) < 10 then raise exception 'SHARE_REASON_REQUIRED'; end if;
  if p_enabled and not exists (
    select 1 from public.share_offering_inventory i join public.share_payment_destinations d on d.payment_entity = i.payment_entity
    where i.offering_id = p_offering_id and d.enabled) then
    raise exception 'SHARE_DESTINATION_REQUIRED';
  end if;
  update public.share_offering_inventory
  set enabled = p_enabled, reason = nullif(btrim(coalesce(p_reason, '')), ''), changed_by = p_actor_user_id, changed_at = now()
  where offering_id = p_offering_id;
  if not found then raise exception 'SHARE_OFFERING_NOT_FOUND'; end if;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'set_share_offering_enabled', 'share_offering_inventory', gen_random_uuid(),
          jsonb_build_object('offering_id', p_offering_id, 'enabled', p_enabled, 'reason', p_reason));
  return jsonb_build_object('offeringId', p_offering_id, 'enabled', p_enabled);
end $$;

create function public.set_share_payment_destination_server(
  p_actor_user_id uuid, p_payment_entity text, p_instructions text, p_uses_pisao_qr boolean, p_enabled boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  update public.share_payment_destinations
  set instructions = nullif(btrim(coalesce(p_instructions, '')), ''), uses_pisao_qr = coalesce(p_uses_pisao_qr, false),
      enabled = coalesce(p_enabled, false), changed_by = p_actor_user_id, changed_at = now()
  where payment_entity = p_payment_entity;
  if not found then raise exception 'SHARE_DESTINATION_NOT_FOUND'; end if;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'set_share_payment_destination', 'share_payment_destinations', gen_random_uuid(),
          jsonb_build_object('payment_entity', p_payment_entity, 'enabled', p_enabled, 'uses_pisao_qr', p_uses_pisao_qr));
  return jsonb_build_object('paymentEntity', p_payment_entity, 'enabled', coalesce(p_enabled, false));
end $$;

create function public.create_share_purchase_server(
  p_user_id uuid, p_offering_id text, p_tenths integer, p_idempotency_key text,
  p_payment_reference text, p_risk_ack_version text, p_risk_ack_ip text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_inv public.share_offering_inventory;
  v_dest public.share_payment_destinations;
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

  -- Bloquea la oferta: la verificación de disponibilidad y la reserva son atómicas.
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
    payment_reference, risk_ack_version, risk_ack_ip, expires_at, idempotency_key)
  values (p_user_id, p_offering_id, p_tenths, v_inv.price_per_percent_cop, v_inv.price_per_percent_cop * p_tenths / 10,
    v_inv.payment_entity, p_payment_reference, p_risk_ack_version, left(p_risk_ack_ip, 64), now() + interval '48 hours', p_idempotency_key)
  returning * into v_row;
  insert into public.share_purchase_events(purchase_id, actor_user_id, actor_kind, event_type, to_status, detail)
  values (v_row.id, p_user_id, 'USER', 'RESERVED', 'AWAITING_PAYMENT',
          jsonb_build_object('offering_id', p_offering_id, 'tenths', p_tenths, 'amount_cop', v_row.amount_cop, 'risk_ack_version', p_risk_ack_version));
  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'paymentReference', v_row.payment_reference,
                            'expiresAt', v_row.expires_at, 'replayed', false);
end $$;

create function public.attach_share_purchase_proof_server(
  p_user_id uuid, p_purchase_id uuid, p_storage_path text, p_sha256 text, p_mime text, p_original_name text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.share_purchases;
begin
  select * into v_row from public.share_purchases where id = p_purchase_id and user_id = p_user_id for update;
  if not found then raise exception 'SHARE_NOT_FOUND'; end if;
  if v_row.status = 'PAYMENT_SUBMITTED' and v_row.proof_sha256 = p_sha256 then
    return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'replayed', true);
  end if;
  if v_row.status <> 'AWAITING_PAYMENT' then raise exception 'SHARE_STATE_INVALID'; end if;
  if v_row.expires_at < now() then
    update public.share_purchases set status = 'EXPIRED', updated_at = now() where id = v_row.id;
    insert into public.share_purchase_events(purchase_id, actor_kind, event_type, from_status, to_status)
    values (v_row.id, 'SYSTEM', 'EXPIRED', 'AWAITING_PAYMENT', 'EXPIRED');
    return jsonb_build_object('error', 'SHARE_EXPIRED');
  end if;
  if exists (select 1 from public.share_purchases where proof_sha256 = p_sha256 and id <> v_row.id) then raise exception 'SHARE_PROOF_DUPLICATE'; end if;
  update public.share_purchases
  set status = 'PAYMENT_SUBMITTED', proof_storage_path = p_storage_path, proof_sha256 = p_sha256, proof_mime = p_mime,
      proof_original_name = left(p_original_name, 180), proof_submitted_at = now(), updated_at = now()
  where id = v_row.id;
  insert into public.share_purchase_events(purchase_id, actor_user_id, actor_kind, event_type, from_status, to_status, detail)
  values (v_row.id, p_user_id, 'USER', 'PROOF_SUBMITTED', 'AWAITING_PAYMENT', 'PAYMENT_SUBMITTED', jsonb_build_object('proof_sha256', p_sha256));
  return jsonb_build_object('id', v_row.id, 'status', 'PAYMENT_SUBMITTED', 'replayed', false);
end $$;

-- Única vía que vende el porcentaje: SUPER_ADMIN declara el monto recibido en su banco; debe coincidir exactamente.
create function public.confirm_share_purchase_payment_server(
  p_actor_user_id uuid, p_purchase_id uuid, p_received_amount_cop bigint, p_note text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.share_purchases;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'SHARE_NOTE_REQUIRED'; end if;
  select * into v_row from public.share_purchases where id = p_purchase_id for update;
  if not found then raise exception 'SHARE_NOT_FOUND'; end if;
  if v_row.status = 'CONFIRMED' then return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'replayed', true); end if;
  if v_row.status <> 'PAYMENT_SUBMITTED' then raise exception 'SHARE_STATE_INVALID'; end if;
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
  insert into public.share_purchase_events(purchase_id, actor_user_id, actor_kind, event_type, from_status, to_status, detail)
  values (v_row.id, p_actor_user_id, 'ADMIN', 'PAYMENT_CONFIRMED', 'PAYMENT_SUBMITTED', 'CONFIRMED',
          jsonb_build_object('received_amount_cop', p_received_amount_cop, 'note', btrim(p_note)));
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'confirm_share_purchase_payment', 'share_purchases', v_row.id,
          jsonb_build_object('offering_id', v_row.offering_id, 'tenths', v_row.tenths, 'amount_cop', v_row.amount_cop,
                             'payment_reference', v_row.payment_reference, 'single_operator', true));
  return jsonb_build_object('id', v_row.id, 'status', 'CONFIRMED', 'replayed', false);
end $$;

-- Rechazar libera el porcentaje reservado; revertir libera uno ya confirmado (devolución fuera de la plataforma).
create function public.close_share_purchase_server(
  p_actor_user_id uuid, p_purchase_id uuid, p_action text, p_note text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.share_purchases; v_to text;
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
  insert into public.share_purchase_events(purchase_id, actor_user_id, actor_kind, event_type, from_status, to_status, detail)
  values (v_row.id, p_actor_user_id, 'ADMIN', case p_action when 'REJECT' then 'REJECTED' else 'REVERSED' end, v_row.status, v_to,
          jsonb_build_object('note', btrim(p_note)));
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, case p_action when 'REJECT' then 'reject_share_purchase' else 'reverse_share_purchase' end,
          'share_purchases', v_row.id, jsonb_build_object('offering_id', v_row.offering_id, 'tenths', v_row.tenths, 'from_status', v_row.status));
  return jsonb_build_object('id', v_row.id, 'status', v_to, 'replayed', false);
end $$;

revoke all on function
  public._share_committed_tenths(text),
  public.expire_stale_share_purchases_server(),
  public.share_offering_availability_server(),
  public.set_share_offering_enabled_server(uuid, text, boolean, text),
  public.set_share_payment_destination_server(uuid, text, text, boolean, boolean),
  public.create_share_purchase_server(uuid, text, integer, text, text, text, text),
  public.attach_share_purchase_proof_server(uuid, uuid, text, text, text, text),
  public.confirm_share_purchase_payment_server(uuid, uuid, bigint, text),
  public.close_share_purchase_server(uuid, uuid, text, text),
  public.share_purchases_guard_immutable(),
  public.share_purchase_events_append_only()
from public, anon, authenticated;
grant execute on function
  public.expire_stale_share_purchases_server(),
  public.share_offering_availability_server(),
  public.set_share_offering_enabled_server(uuid, text, boolean, text),
  public.set_share_payment_destination_server(uuid, text, text, boolean, boolean),
  public.create_share_purchase_server(uuid, text, integer, text, text, text, text),
  public.attach_share_purchase_proof_server(uuid, uuid, text, text, text, text),
  public.confirm_share_purchase_payment_server(uuid, uuid, bigint, text),
  public.close_share_purchase_server(uuid, uuid, text, text)
to service_role;
