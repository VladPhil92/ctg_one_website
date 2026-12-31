-- 0218: PISÁO mutuo — la tasa de interés depende del plazo (decisión de Pablo, 2026-12-31).
--
-- Tasas mensuales vencidas sobre saldo: 12 meses 3 % (300 pb), 24 meses 2,6 % (260 pb), 36 meses 2,3 % (230 pb).
-- Efectivo anual equivalente redondeado hacia arriba a punto básico: 4258 / 3608 / 3138 pb.
--
-- Qué NO cambia: los mutuos ya firmados conservan su tasa (monthly_rate_bp se fijó al firmar y sigue siendo 300 en
-- todos los existentes); sus cuotas ya generadas no se tocan; ninguna fila existente se modifica. La tasa de cada mutuo
-- se guarda en la propia fila y las funciones de cuotas y de aceleración la leen de allí.
-- Qué cambia: (1) la restricción de monthly_rate_bp admite 230, 260 y 300; (2) un disparador al INSERTAR exige que la
-- tasa corresponda al plazo; (3) create_pisao_loan_server fija la tasa por plazo y compara su efectivo anual con el tope
-- certificado; (4) confirm_pisao_loan_payment_server y private.ctg_accelerate_apply_to_schedule calculan el interés con
-- la tasa del mutuo. Permisos, firmas y demás comportamiento idénticos.

alter table public.pisao_loans drop constraint pisao_loans_monthly_rate_bp_check;
alter table public.pisao_loans add constraint pisao_loans_monthly_rate_bp_check check (monthly_rate_bp in (230, 260, 300));

create function public._pisao_rate_bp_for_term(p_term_months integer)
returns integer language sql immutable set search_path = '' as $$
  select case p_term_months when 12 then 300 when 24 then 260 when 36 then 230 end;
$$;

create function public._pisao_effective_annual_bp_for_term(p_term_months integer)
returns integer language sql immutable set search_path = '' as $$
  select case p_term_months when 12 then 4258 when 24 then 3608 when 36 then 3138 end;
$$;

-- Interés mensual en enteros: round-half-up de saldo * tasa_pb / 10000 (sin punto flotante).
create function public._pisao_monthly_interest(p_balance bigint, p_rate_bp integer)
returns bigint language sql immutable set search_path = '' as $$
  select (p_balance * p_rate_bp + 5000) / 10000;
$$;

create function public._pisao_enforce_rate_for_term()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.monthly_rate_bp is distinct from public._pisao_rate_bp_for_term(new.term_months) then
    raise exception 'PISAO_RATE_TERM_MISMATCH';
  end if;
  return new;
end $$;
create trigger pisao_loans_rate_for_term before insert on public.pisao_loans
  for each row execute function public._pisao_enforce_rate_for_term();

revoke all on function public._pisao_rate_bp_for_term(integer) from public, anon, authenticated, service_role;
revoke all on function public._pisao_effective_annual_bp_for_term(integer) from public, anon, authenticated, service_role;
revoke all on function public._pisao_monthly_interest(bigint, integer) from public, anon, authenticated, service_role;
revoke all on function public._pisao_enforce_rate_for_term() from public, anon, authenticated, service_role;

create or replace function public.create_pisao_loan_server(
  p_user_id uuid, p_amount_cop bigint, p_term_months integer,
  p_contract_version text, p_contract_sha256 text, p_contract_snapshot text,
  p_accepted_ip text, p_idempotency_key text, p_payment_reference text, p_accepted_at timestamptz
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_settings public.pisao_loan_settings;
  v_existing public.pisao_loans;
  v_row public.pisao_loans;
  v_open integer;
  v_cert public.pisao_rate_certifications;
  v_ceiling integer;
  v_rate_bp integer;
  v_ea_bp integer;
  v_obligations integer;
  v_lenders integer;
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

  -- One lock for the whole offer, so the aggregate limits cannot be passed by concurrent requests.
  perform pg_advisory_xact_lock(hashtextextended('pisao_loan:offer', 0));
  if not exists (select 1 from public.pisao_loan_invitations i where i.user_id = p_user_id and i.revoked_at is null) then
    raise exception 'PISAO_INVITATION_REQUIRED';
  end if;

  -- Usury ceiling for the productive-credit band of this amount, as certified for today (Bogota).
  select * into v_cert from public.pisao_rate_certifications c
    where (now() at time zone 'America/Bogota')::date between c.valid_from and c.valid_to
    order by c.seq desc limit 1;
  if not found then raise exception 'PISAO_RATE_UNCERTIFIED'; end if;
  v_ceiling := case
    when p_amount_cop <= 6 * v_cert.smmlv_cop then v_cert.ceiling_up_to_6_bp
    when p_amount_cop <= 25 * v_cert.smmlv_cop then v_cert.ceiling_up_to_25_bp
    when p_amount_cop <= 120 * v_cert.smmlv_cop then v_cert.ceiling_up_to_120_bp
  end;
  -- The rate depends on the term (0218): 12 months 3 %, 24 months 2.6 %, 36 months 2.3 % monthly. Its effective
  -- annual equivalent, rounded up to a basis point, is 4258 / 3608 / 3138 and must not exceed the certified ceiling.
  v_rate_bp := public._pisao_rate_bp_for_term(p_term_months);
  v_ea_bp := public._pisao_effective_annual_bp_for_term(p_term_months);
  if v_rate_bp is null or v_ea_bp is null then raise exception 'PISAO_TERM_INVALID'; end if;
  if v_ceiling is null or v_ceiling < v_ea_bp then raise exception 'PISAO_RATE_ABOVE_LIMIT'; end if;

  perform public.expire_stale_pisao_loans_server();
  select count(*) into v_open from public.pisao_loans
  where user_id = p_user_id and status in ('AWAITING_PAYMENT', 'PAYMENT_SUBMITTED');
  if v_open >= 3 then raise exception 'PISAO_OPEN_LIMIT'; end if;

  -- Aggregate limits from the legal opinion: at most 18 lenders and 45 outstanding obligations.
  select count(*), count(distinct user_id) into v_obligations, v_lenders from public.pisao_loans
  where status in ('AWAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'ACTIVE');
  if v_obligations >= 45 or (v_lenders >= 18 and not exists (
      select 1 from public.pisao_loans where user_id = p_user_id and status in ('AWAITING_PAYMENT', 'PAYMENT_SUBMITTED', 'ACTIVE'))) then
    raise exception 'PISAO_OFFER_LIMIT';
  end if;

  -- La referencia y la hora de aceptación forman parte del texto firmado (y de su hash); las fija el
  -- servidor de aplicación y la base de datos exige que la hora sea reciente.
  if p_payment_reference !~ '^PISAO-[A-Z0-9]{8}$' or p_accepted_at is null
     or abs(extract(epoch from (now() - p_accepted_at))) > 120 then
    raise exception 'PISAO_ACCEPTANCE_INVALID';
  end if;

  insert into public.pisao_loans(
    user_id, amount_cop, term_months, payment_reference, contract_version, contract_sha256,
    contract_snapshot, accepted_at, accepted_ip, expires_at, idempotency_key, monthly_rate_bp
  ) values (
    p_user_id, p_amount_cop, p_term_months, p_payment_reference, p_contract_version, p_contract_sha256,
    p_contract_snapshot, p_accepted_at, left(p_accepted_ip, 64), now() + interval '48 hours', p_idempotency_key, v_rate_bp
  ) returning * into v_row;

  insert into public.pisao_loan_events(loan_id, actor_user_id, actor_kind, event_type, to_status, detail)
  values (v_row.id, p_user_id, 'USER', 'CONTRACT_ACCEPTED', 'AWAITING_PAYMENT',
    jsonb_build_object('contract_version', p_contract_version, 'contract_sha256', p_contract_sha256,
                       'amount_cop', p_amount_cop, 'term_months', p_term_months, 'accepted_at', v_row.accepted_at));
  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'paymentReference', v_row.payment_reference,
                            'expiresAt', v_row.expires_at, 'replayed', false);
end $$;

create or replace function public.confirm_pisao_loan_payment_server(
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
    -- Return instead of raising: a raise would roll back the audit row just written.
    return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'error', 'PISAO_AMOUNT_MISMATCH');
  end if;

  update public.pisao_loans
  set status = 'ACTIVE', received_amount_cop = p_received_amount_cop, confirmed_by = p_actor_user_id,
      confirmed_at = now(), review_note = left(btrim(p_note), 500), updated_at = now()
  where id = v_row.id;

  v_balance := v_row.amount_cop;
  v_principal_each := v_row.amount_cop / 3;
  for v_month in 1..v_row.term_months loop
    v_interest := public._pisao_monthly_interest(v_balance, v_row.monthly_rate_bp);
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

create or replace function private.ctg_accelerate_apply_to_schedule(p_loan_id uuid, p_amount_cop bigint)
returns jsonb language plpgsql set search_path = pg_catalog, public as $$
declare
  v_snapshot jsonb;
  v_outstanding bigint;
  v_first_opening bigint;
  v_remaining bigint := p_amount_cop;
  v_take bigint;
  v_balance bigint;
  v_rate_bp integer;
  r record;
begin
  -- Interest is recalculated at the rate fixed in this loan's contract (it depends on the term, 0218).
  select monthly_rate_bp into v_rate_bp from public.pisao_loans where id = p_loan_id;
  if v_rate_bp is null then raise exception 'ACCELERATE_SCHEDULE_INVARIANT'; end if;
  select jsonb_agg(jsonb_build_object('month_no', month_no, 'opening', opening_balance_cop, 'interest', interest_cop, 'principal', principal_cop) order by month_no),
         coalesce(sum(principal_cop), 0)
    into v_snapshot, v_outstanding
    from public.pisao_loan_installments where loan_id = p_loan_id and status = 'PENDING';
  if v_snapshot is null then raise exception 'ACCELERATE_NO_PENDING_INSTALLMENTS'; end if;
  select opening_balance_cop into v_first_opening from public.pisao_loan_installments
   where loan_id = p_loan_id and status = 'PENDING' order by month_no limit 1;
  if v_first_opening <> v_outstanding then raise exception 'ACCELERATE_SCHEDULE_INVARIANT'; end if;
  -- Strictly less than the outstanding principal: settling a contract in full is a different contractual act.
  if p_amount_cop <= 0 or p_amount_cop >= v_outstanding then raise exception 'ACCELERATE_AMOUNT_OUT_OF_RANGE'; end if;

  for r in select month_no, principal_cop from public.pisao_loan_installments
            where loan_id = p_loan_id and status = 'PENDING' and principal_cop > 0 order by month_no desc for update loop
    exit when v_remaining = 0;
    v_take := least(r.principal_cop, v_remaining);
    update public.pisao_loan_installments set principal_cop = principal_cop - v_take
     where loan_id = p_loan_id and month_no = r.month_no;
    v_remaining := v_remaining - v_take;
  end loop;
  if v_remaining <> 0 then raise exception 'ACCELERATE_SCHEDULE_INVARIANT'; end if;

  v_balance := v_first_opening - p_amount_cop;
  for r in select month_no, principal_cop from public.pisao_loan_installments
            where loan_id = p_loan_id and status = 'PENDING' order by month_no loop
    update public.pisao_loan_installments
       set opening_balance_cop = v_balance, interest_cop = public._pisao_monthly_interest(v_balance, v_rate_bp)
     where loan_id = p_loan_id and month_no = r.month_no;
    v_balance := v_balance - r.principal_cop;
  end loop;
  if v_balance <> 0 then raise exception 'ACCELERATE_SCHEDULE_INVARIANT'; end if;
  return v_snapshot;
end;
$$;
