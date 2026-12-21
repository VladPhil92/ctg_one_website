-- PISÁO mutuo: the SUPER_ADMIN may discard a request that never completed the
-- proof upload (status AWAITING_PAYMENT, no proof_storage_path). Such a row is a
-- draft: it is not an investment and holds no money. Requests with a proof
-- (PAYMENT_SUBMITTED, ACTIVE, COMPLETED) and decided ones are never deletable.
-- The permanent trace is the admin_audit_log row written in the same transaction.

-- Events stay append-only for everyone except this one function: the delete
-- trigger accepts a row only while the definer function has flagged that exact loan.
create or replace function public.pisao_loan_events_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE'
     and current_setting('ctg.pisao_draft_discard', true) = old.loan_id::text then
    return old;
  end if;
  raise exception 'PISAO_LOAN_EVENTS_APPEND_ONLY';
end $$;

create function public.discard_unproofed_pisao_loan_server(p_actor_user_id uuid, p_loan_id uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_row public.pisao_loans;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  select * into v_row from public.pisao_loans where id = p_loan_id for update;
  if not found then raise exception 'PISAO_NOT_FOUND'; end if;
  if v_row.status <> 'AWAITING_PAYMENT' or v_row.proof_storage_path is not null
     or v_row.proof_sha256 is not null or v_row.proof_submitted_at is not null
     or v_row.confirmed_at is not null or v_row.received_amount_cop is not null
     or exists (select 1 from public.pisao_loan_installments i where i.loan_id = v_row.id) then
    raise exception 'PISAO_STATE_INVALID';
  end if;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'discard_unproofed_pisao_loan', 'pisao_loans', v_row.id, jsonb_build_object(
    'owner_user_id', v_row.user_id, 'amount_cop', v_row.amount_cop, 'term_months', v_row.term_months,
    'payment_reference', v_row.payment_reference, 'created_at', v_row.created_at,
    'status', v_row.status, 'note', nullif(left(btrim(coalesce(p_note, '')), 500), '')));
  perform set_config('ctg.pisao_draft_discard', v_row.id::text, true);
  -- Deleting events also removes their outbox rows (on delete cascade); nothing is left orphaned.
  delete from public.pisao_loan_events where loan_id = v_row.id;
  delete from public.pisao_loan_email_outbox where loan_id = v_row.id;
  delete from public.pisao_loans where id = v_row.id;
  perform set_config('ctg.pisao_draft_discard', '', true);
  return jsonb_build_object('id', v_row.id, 'discarded', true);
end $$;

revoke all on function public.discard_unproofed_pisao_loan_server(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.discard_unproofed_pisao_loan_server(uuid, uuid, text) to service_role;
