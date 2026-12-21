-- 0176: PISÁO mutuo con interés (aceptación de contrato, comprobante, validación del SUPER_ADMIN,
-- calendario de pagos y marca de intereses pagados).
--
-- Este registro es independiente de la billetera: NO escribe en el libro mayor canónico de Saldo CTG
-- ni en wallets.balance_cents. La posición "Inversión en PISÁO" es capital comprometido con un tercero
-- (Grupo PISÁO Food & Drinks S.A.S.), no saldo gastable ni retirable. Solo se activa tras la confirmación
-- de un SUPER_ADMIN que declara el monto recibido en su banco y coincide exactamente con el solicitado.
--
-- Todo acceso es de servidor (service_role). El cobro está apagado por defecto (pisao_loan_settings).

create table public.pisao_loan_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  approved_contract_version text,
  reason text,
  changed_by uuid references auth.users(id),
  changed_at timestamptz not null default now(),
  check (not enabled or (approved_contract_version is not null and length(btrim(coalesce(reason, ''))) >= 10))
);
insert into public.pisao_loan_settings(singleton, enabled) values (true, false);

create table public.pisao_loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  amount_cop bigint not null check (amount_cop between 100000 and 100000000),
  term_months integer not null check (term_months in (12, 24, 36)),
  monthly_rate_bp integer not null default 300 check (monthly_rate_bp = 300),
  status text not null default 'AWAITING_PAYMENT'
    check (status in ('AWAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'ACTIVE', 'COMPLETED', 'REJECTED', 'EXPIRED')),
  payment_reference text not null unique check (payment_reference ~ '^PISAO-[A-Z0-9]{8}$'),
  contract_version text not null,
  contract_sha256 text not null check (contract_sha256 ~ '^[0-9a-f]{64}$'),
  contract_snapshot text not null check (char_length(contract_snapshot) between 200 and 60000),
  accepted_at timestamptz not null default now(),
  accepted_ip text check (accepted_ip is null or char_length(accepted_ip) <= 64),
  expires_at timestamptz not null,
  proof_storage_path text,
  proof_sha256 text check (proof_sha256 is null or proof_sha256 ~ '^[0-9a-f]{64}$'),
  proof_mime text,
  proof_original_name text check (proof_original_name is null or char_length(proof_original_name) <= 180),
  proof_submitted_at timestamptz,
  received_amount_cop bigint check (received_amount_cop is null or received_amount_cop > 0),
  confirmed_by uuid references auth.users(id),
  confirmed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 500),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key),
  check (status not in ('ACTIVE', 'COMPLETED') or (received_amount_cop = amount_cop and confirmed_by is not null and confirmed_at is not null)),
  check (status not in ('PAYMENT_SUBMITTED', 'ACTIVE', 'COMPLETED') or proof_storage_path is not null)
);
-- Un mismo archivo de comprobante no puede respaldar dos solicitudes.
create unique index pisao_loans_proof_sha256_unique on public.pisao_loans (proof_sha256) where proof_sha256 is not null;
create index pisao_loans_user_idx on public.pisao_loans (user_id, created_at desc);
create index pisao_loans_queue_idx on public.pisao_loans (status, created_at desc);

create table public.pisao_loan_installments (
  loan_id uuid not null references public.pisao_loans(id) on delete restrict,
  month_no integer not null check (month_no between 1 and 36),
  period_end date not null,
  due_date date not null,
  opening_balance_cop bigint not null check (opening_balance_cop >= 0),
  interest_cop bigint not null check (interest_cop >= 0),
  principal_cop bigint not null check (principal_cop >= 0),
  status text not null default 'PENDING' check (status in ('PENDING', 'PAID')),
  paid_at timestamptz,
  paid_by uuid references auth.users(id),
  paid_note text check (paid_note is null or char_length(paid_note) <= 500),
  primary key (loan_id, month_no),
  check ((status = 'PAID') = (paid_at is not null and paid_by is not null))
);

create table public.pisao_loan_events (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references public.pisao_loans(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_kind text not null check (actor_kind in ('USER', 'ADMIN', 'SYSTEM')),
  event_type text not null check (char_length(event_type) between 3 and 60),
  from_status text,
  to_status text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index pisao_loan_events_loan_idx on public.pisao_loan_events (loan_id, created_at);

create function public.pisao_loan_events_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'PISAO_LOAN_EVENTS_APPEND_ONLY';
end $$;
create trigger pisao_loan_events_no_update before update on public.pisao_loan_events
  for each row execute function public.pisao_loan_events_append_only();
create trigger pisao_loan_events_no_delete before delete on public.pisao_loan_events
  for each row execute function public.pisao_loan_events_append_only();

-- Los hechos contractuales no se reescriben: el contrato aceptado, el monto, el plazo y el comprobante son inmutables.
create function public.pisao_loans_guard_immutable()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.user_id <> old.user_id or new.amount_cop <> old.amount_cop or new.term_months <> old.term_months
     or new.contract_sha256 <> old.contract_sha256 or new.contract_snapshot <> old.contract_snapshot
     or new.contract_version <> old.contract_version or new.accepted_at <> old.accepted_at
     or new.payment_reference <> old.payment_reference then
    raise exception 'PISAO_LOAN_CONTRACT_FACTS_IMMUTABLE';
  end if;
  if old.status in ('COMPLETED', 'REJECTED', 'EXPIRED') and new.status <> old.status then
    raise exception 'PISAO_LOAN_TERMINAL_STATE';
  end if;
  return new;
end $$;
create trigger pisao_loans_guard_immutable before update on public.pisao_loans
  for each row execute function public.pisao_loans_guard_immutable();

alter table public.pisao_loan_settings enable row level security;
alter table public.pisao_loans enable row level security;
alter table public.pisao_loan_installments enable row level security;
alter table public.pisao_loan_events enable row level security;
revoke all on public.pisao_loan_settings from public, anon, authenticated, service_role;
revoke all on public.pisao_loans from public, anon, authenticated, service_role;
revoke all on public.pisao_loan_installments from public, anon, authenticated, service_role;
revoke all on public.pisao_loan_events from public, anon, authenticated, service_role;
grant select on public.pisao_loan_settings to service_role;
grant select on public.pisao_loans to service_role;
grant select on public.pisao_loan_installments to service_role;
grant select on public.pisao_loan_events to service_role;

comment on table public.pisao_loans is
  'Mutuo con interés con Grupo PISÁO Food & Drinks S.A.S. Independiente de Saldo CTG: no escribe en el libro mayor de la billetera.';

-- Interés mensual en enteros: round-half-up de saldo * 3 / 100 (sin punto flotante).
create function public._pisao_monthly_interest(p_balance bigint)
returns bigint language sql immutable set search_path = '' as $$
  select (p_balance * 3 + 50) / 100;
$$;

create function public._pisao_assert_super_admin(p_actor uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_actor is null then raise exception 'ADMIN_ACTOR_FORBIDDEN'; end if;
  perform set_config('request.jwt.claim.sub', p_actor::text, true);
  if not exists (select 1 from public.profiles p where p.id = p_actor and p.role = 'admin')
     or public.get_investment_role() <> 'SUPER_ADMIN' then
    raise exception 'ADMIN_ACTOR_FORBIDDEN';
  end if;
end $$;

create function public.set_pisao_loan_settings_server(
  p_actor_user_id uuid, p_enabled boolean, p_approved_contract_version text, p_reason text
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_enabled is null then raise exception 'PISAO_SETTINGS_INVALID'; end if;
  if p_enabled and (nullif(btrim(coalesce(p_approved_contract_version, '')), '') is null
                    or length(btrim(coalesce(p_reason, ''))) < 10) then
    raise exception 'PISAO_SETTINGS_REASON_REQUIRED';
  end if;
  update public.pisao_loan_settings
  set enabled = p_enabled,
      approved_contract_version = case when p_enabled then btrim(p_approved_contract_version) else approved_contract_version end,
      reason = nullif(btrim(coalesce(p_reason, '')), ''),
      changed_by = p_actor_user_id, changed_at = now()
  where singleton;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'set_pisao_loan_settings', 'pisao_loan_settings',
    '00000000-0000-0000-0000-000000000176'::uuid,
    jsonb_build_object('enabled', p_enabled, 'approved_contract_version', p_approved_contract_version, 'reason', p_reason));
  return jsonb_build_object('enabled', p_enabled);
end $$;

-- Marca vencidas las solicitudes sin comprobante a tiempo. No toca nada con comprobante.
create function public.expire_stale_pisao_loans_server()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_count integer := 0; v_row record;
begin
  for v_row in
    select id from public.pisao_loans
    where status = 'AWAITING_PAYMENT' and expires_at < now()
    for update skip locked
  loop
    update public.pisao_loans set status = 'EXPIRED', updated_at = now() where id = v_row.id;
    insert into public.pisao_loan_events(loan_id, actor_kind, event_type, from_status, to_status)
    values (v_row.id, 'SYSTEM', 'EXPIRED', 'AWAITING_PAYMENT', 'EXPIRED');
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

create function public.create_pisao_loan_server(
  p_user_id uuid, p_amount_cop bigint, p_term_months integer,
  p_contract_version text, p_contract_sha256 text, p_contract_snapshot text,
  p_accepted_ip text, p_idempotency_key text, p_payment_reference text, p_accepted_at timestamptz
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_settings public.pisao_loan_settings;
  v_existing public.pisao_loans;
  v_row public.pisao_loans;
  v_open integer;
begin
  if p_user_id is null or not exists (select 1 from public.profiles p where p.id = p_user_id and p.kyc_status = 'verified') then
    raise exception 'PISAO_KYC_REQUIRED';
  end if;
  if p_idempotency_key is null or char_length(p_idempotency_key) not between 8 and 100 then
    raise exception 'PISAO_IDEMPOTENCY_REQUIRED';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pisao_loan:' || p_user_id::text, 0));

  select * into v_existing from public.pisao_loans where user_id = p_user_id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('id', v_existing.id, 'status', v_existing.status, 'paymentReference', v_existing.payment_reference, 'replayed', true);
  end if;

  select * into v_settings from public.pisao_loan_settings where singleton;
  if not coalesce(v_settings.enabled, false) or v_settings.approved_contract_version is distinct from p_contract_version then
    raise exception 'PISAO_LOANS_DISABLED';
  end if;

  perform public.expire_stale_pisao_loans_server();
  select count(*) into v_open from public.pisao_loans
  where user_id = p_user_id and status in ('AWAITING_PAYMENT', 'PAYMENT_SUBMITTED');
  if v_open >= 3 then raise exception 'PISAO_OPEN_LIMIT'; end if;

  -- La referencia y la hora de aceptación forman parte del texto firmado (y de su hash); las fija el
  -- servidor de aplicación y la base de datos exige que la hora sea reciente.
  if p_payment_reference !~ '^PISAO-[A-Z0-9]{8}$' or p_accepted_at is null
     or abs(extract(epoch from (now() - p_accepted_at))) > 120 then
    raise exception 'PISAO_ACCEPTANCE_INVALID';
  end if;

  insert into public.pisao_loans(
    user_id, amount_cop, term_months, payment_reference, contract_version, contract_sha256,
    contract_snapshot, accepted_at, accepted_ip, expires_at, idempotency_key
  ) values (
    p_user_id, p_amount_cop, p_term_months, p_payment_reference, p_contract_version, p_contract_sha256,
    p_contract_snapshot, p_accepted_at, left(p_accepted_ip, 64), now() + interval '48 hours', p_idempotency_key
  ) returning * into v_row;

  insert into public.pisao_loan_events(loan_id, actor_user_id, actor_kind, event_type, to_status, detail)
  values (v_row.id, p_user_id, 'USER', 'CONTRACT_ACCEPTED', 'AWAITING_PAYMENT',
    jsonb_build_object('contract_version', p_contract_version, 'contract_sha256', p_contract_sha256,
                       'amount_cop', p_amount_cop, 'term_months', p_term_months, 'accepted_at', v_row.accepted_at));
  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'paymentReference', v_row.payment_reference,
                            'expiresAt', v_row.expires_at, 'replayed', false);
end $$;

create function public.attach_pisao_loan_proof_server(
  p_user_id uuid, p_loan_id uuid, p_storage_path text, p_sha256 text, p_mime text, p_original_name text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.pisao_loans;
begin
  select * into v_row from public.pisao_loans where id = p_loan_id and user_id = p_user_id for update;
  if not found then raise exception 'PISAO_NOT_FOUND'; end if;
  if v_row.status = 'PAYMENT_SUBMITTED' and v_row.proof_sha256 = p_sha256 then
    return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'replayed', true);
  end if;
  if v_row.status <> 'AWAITING_PAYMENT' then raise exception 'PISAO_STATE_INVALID'; end if;
  if v_row.expires_at < now() then
    update public.pisao_loans set status = 'EXPIRED', updated_at = now() where id = v_row.id;
    insert into public.pisao_loan_events(loan_id, actor_kind, event_type, from_status, to_status)
    values (v_row.id, 'SYSTEM', 'EXPIRED', 'AWAITING_PAYMENT', 'EXPIRED');
    raise exception 'PISAO_EXPIRED';
  end if;
  if exists (select 1 from public.pisao_loans where proof_sha256 = p_sha256 and id <> v_row.id) then
    raise exception 'PISAO_PROOF_DUPLICATE';
  end if;
  update public.pisao_loans
  set status = 'PAYMENT_SUBMITTED', proof_storage_path = p_storage_path, proof_sha256 = p_sha256,
      proof_mime = p_mime, proof_original_name = left(p_original_name, 180),
      proof_submitted_at = now(), updated_at = now()
  where id = v_row.id;
  insert into public.pisao_loan_events(loan_id, actor_user_id, actor_kind, event_type, from_status, to_status, detail)
  values (v_row.id, p_user_id, 'USER', 'PROOF_SUBMITTED', 'AWAITING_PAYMENT', 'PAYMENT_SUBMITTED',
          jsonb_build_object('proof_sha256', p_sha256));
  return jsonb_build_object('id', v_row.id, 'status', 'PAYMENT_SUBMITTED', 'replayed', false);
end $$;

-- Única vía que activa un mutuo: SUPER_ADMIN declara el monto recibido en su banco; debe coincidir exactamente.
create function public.confirm_pisao_loan_payment_server(
  p_actor_user_id uuid, p_loan_id uuid, p_received_amount_cop bigint, p_note text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row public.pisao_loans;
  v_balance bigint;
  v_principal_each bigint;
  v_month integer;
  v_interest bigint;
  v_principal bigint;
  v_period_end date;
  v_start date := (now() at time zone 'America/Bogota')::date;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'PISAO_NOTE_REQUIRED'; end if;
  select * into v_row from public.pisao_loans where id = p_loan_id for update;
  if not found then raise exception 'PISAO_NOT_FOUND'; end if;
  if v_row.status in ('ACTIVE', 'COMPLETED') then
    return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'replayed', true);
  end if;
  if v_row.status <> 'PAYMENT_SUBMITTED' then raise exception 'PISAO_STATE_INVALID'; end if;
  if p_received_amount_cop is distinct from v_row.amount_cop then
    insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
    values (p_actor_user_id, 'pisao_loan_amount_mismatch', 'pisao_loans', v_row.id,
            jsonb_build_object('expected_cop', v_row.amount_cop, 'declared_cop', p_received_amount_cop));
    raise exception 'PISAO_AMOUNT_MISMATCH';
  end if;

  update public.pisao_loans
  set status = 'ACTIVE', received_amount_cop = p_received_amount_cop, confirmed_by = p_actor_user_id,
      confirmed_at = now(), review_note = left(btrim(p_note), 500), updated_at = now()
  where id = v_row.id;

  v_balance := v_row.amount_cop;
  v_principal_each := v_row.amount_cop / 3;
  for v_month in 1..v_row.term_months loop
    v_interest := public._pisao_monthly_interest(v_balance);
    v_principal := case
      when v_month < v_row.term_months - 2 then 0
      when v_month = v_row.term_months then v_balance
      else v_principal_each end;
    v_period_end := (v_start + make_interval(months => v_month))::date;
    insert into public.pisao_loan_installments(loan_id, month_no, period_end, due_date, opening_balance_cop, interest_cop, principal_cop)
    values (v_row.id, v_month, v_period_end, v_period_end + 5, v_balance, v_interest, v_principal);
    v_balance := v_balance - v_principal;
  end loop;
  if v_balance <> 0 then raise exception 'PISAO_SCHEDULE_INVARIANT'; end if;

  insert into public.pisao_loan_events(loan_id, actor_user_id, actor_kind, event_type, from_status, to_status, detail)
  values (v_row.id, p_actor_user_id, 'ADMIN', 'PAYMENT_CONFIRMED', 'PAYMENT_SUBMITTED', 'ACTIVE',
          jsonb_build_object('received_amount_cop', p_received_amount_cop, 'note', btrim(p_note)));
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'confirm_pisao_loan_payment', 'pisao_loans', v_row.id,
          jsonb_build_object('amount_cop', v_row.amount_cop, 'term_months', v_row.term_months,
                             'payment_reference', v_row.payment_reference, 'single_operator', true));
  return jsonb_build_object('id', v_row.id, 'status', 'ACTIVE', 'replayed', false);
end $$;

create function public.reject_pisao_loan_server(p_actor_user_id uuid, p_loan_id uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.pisao_loans;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if length(btrim(coalesce(p_note, ''))) < 5 then raise exception 'PISAO_NOTE_REQUIRED'; end if;
  select * into v_row from public.pisao_loans where id = p_loan_id for update;
  if not found then raise exception 'PISAO_NOT_FOUND'; end if;
  if v_row.status = 'REJECTED' then return jsonb_build_object('id', v_row.id, 'status', 'REJECTED', 'replayed', true); end if;
  if v_row.status not in ('AWAITING_PAYMENT', 'PAYMENT_SUBMITTED') then raise exception 'PISAO_STATE_INVALID'; end if;
  update public.pisao_loans set status = 'REJECTED', review_note = left(btrim(p_note), 500), updated_at = now() where id = v_row.id;
  insert into public.pisao_loan_events(loan_id, actor_user_id, actor_kind, event_type, from_status, to_status, detail)
  values (v_row.id, p_actor_user_id, 'ADMIN', 'REJECTED', v_row.status, 'REJECTED', jsonb_build_object('note', btrim(p_note)));
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'reject_pisao_loan', 'pisao_loans', v_row.id, jsonb_build_object('from_status', v_row.status));
  return jsonb_build_object('id', v_row.id, 'status', 'REJECTED', 'replayed', false);
end $$;

-- Marca una cuota pagada por PISÁO. Sin comprobante: la evidencia se lleva fuera del sistema. En orden y una sola vez.
create function public.mark_pisao_installment_paid_server(
  p_actor_user_id uuid, p_loan_id uuid, p_month_no integer, p_note text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_loan public.pisao_loans;
  v_inst public.pisao_loan_installments;
  v_pending integer;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  select * into v_loan from public.pisao_loans where id = p_loan_id for update;
  if not found then raise exception 'PISAO_NOT_FOUND'; end if;
  if v_loan.status not in ('ACTIVE', 'COMPLETED') then raise exception 'PISAO_STATE_INVALID'; end if;
  select * into v_inst from public.pisao_loan_installments where loan_id = p_loan_id and month_no = p_month_no for update;
  if not found then raise exception 'PISAO_INSTALLMENT_NOT_FOUND'; end if;
  if v_inst.status = 'PAID' then
    return jsonb_build_object('loanId', p_loan_id, 'monthNo', p_month_no, 'status', 'PAID', 'replayed', true);
  end if;
  if exists (select 1 from public.pisao_loan_installments where loan_id = p_loan_id and month_no < p_month_no and status <> 'PAID') then
    raise exception 'PISAO_INSTALLMENT_OUT_OF_ORDER';
  end if;
  update public.pisao_loan_installments
  set status = 'PAID', paid_at = now(), paid_by = p_actor_user_id, paid_note = nullif(left(btrim(coalesce(p_note, '')), 500), '')
  where loan_id = p_loan_id and month_no = p_month_no;
  select count(*) into v_pending from public.pisao_loan_installments where loan_id = p_loan_id and status <> 'PAID';
  if v_pending = 0 then
    update public.pisao_loans set status = 'COMPLETED', updated_at = now() where id = p_loan_id;
  end if;
  insert into public.pisao_loan_events(loan_id, actor_user_id, actor_kind, event_type, from_status, to_status, detail)
  values (p_loan_id, p_actor_user_id, 'ADMIN', 'INSTALLMENT_PAID', v_loan.status,
          case when v_pending = 0 then 'COMPLETED' else v_loan.status end,
          jsonb_build_object('month_no', p_month_no, 'interest_cop', v_inst.interest_cop, 'principal_cop', v_inst.principal_cop));
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'mark_pisao_installment_paid', 'pisao_loans', p_loan_id,
          jsonb_build_object('month_no', p_month_no, 'interest_cop', v_inst.interest_cop, 'principal_cop', v_inst.principal_cop));
  return jsonb_build_object('loanId', p_loan_id, 'monthNo', p_month_no, 'status', 'PAID',
                            'loanStatus', case when v_pending = 0 then 'COMPLETED' else v_loan.status end, 'replayed', false);
end $$;

revoke all on function public._pisao_monthly_interest(bigint) from public, anon, authenticated, service_role;
revoke all on function public._pisao_assert_super_admin(uuid) from public, anon, authenticated, service_role;
revoke all on function public.set_pisao_loan_settings_server(uuid, boolean, text, text) from public, anon, authenticated, service_role;
revoke all on function public.expire_stale_pisao_loans_server() from public, anon, authenticated, service_role;
revoke all on function public.create_pisao_loan_server(uuid, bigint, integer, text, text, text, text, text, text, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.attach_pisao_loan_proof_server(uuid, uuid, text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.confirm_pisao_loan_payment_server(uuid, uuid, bigint, text) from public, anon, authenticated, service_role;
revoke all on function public.reject_pisao_loan_server(uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.mark_pisao_installment_paid_server(uuid, uuid, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.set_pisao_loan_settings_server(uuid, boolean, text, text) to service_role;
grant execute on function public.expire_stale_pisao_loans_server() to service_role;
grant execute on function public.create_pisao_loan_server(uuid, bigint, integer, text, text, text, text, text, text, timestamptz) to service_role;
grant execute on function public.attach_pisao_loan_proof_server(uuid, uuid, text, text, text, text) to service_role;
grant execute on function public.confirm_pisao_loan_payment_server(uuid, uuid, bigint, text) to service_role;
grant execute on function public.reject_pisao_loan_server(uuid, uuid, text) to service_role;
grant execute on function public.mark_pisao_installment_paid_server(uuid, uuid, integer, text) to service_role;
