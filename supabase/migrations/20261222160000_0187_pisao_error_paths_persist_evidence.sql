-- 0187: PISÁO mutuo — dos rutas de error ya no deshacen su propia evidencia.
--
-- En 0176, confirm_pisao_loan_payment_server escribía la auditoría 'pisao_loan_amount_mismatch' y luego
-- lanzaba PISAO_AMOUNT_MISMATCH; attach_pisao_loan_proof_server marcaba EXPIRED (con evento) y luego lanzaba
-- PISAO_EXPIRED. En PostgreSQL un RAISE EXCEPTION revierte toda la transacción de la función, así que ninguna
-- de esas dos escrituras quedaba. Ahora ambas funciones DEVUELVEN {"error": ...} tras escribir, y el servidor
-- de aplicación traduce el campo "error" al mismo código HTTP de antes (409 AMOUNT_MISMATCH / 410 EXPIRED).
-- Firmas, permisos y demás comportamiento idénticos. No cambia datos existentes.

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

create or replace function public.attach_pisao_loan_proof_server(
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
    -- Return instead of raising: a raise would roll back the EXPIRED transition and its event.
    return jsonb_build_object('id', v_row.id, 'status', 'EXPIRED', 'error', 'PISAO_EXPIRED');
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
