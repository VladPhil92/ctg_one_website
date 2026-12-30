-- 0209 withdrawal_review_hardening
-- Findings from the review of the withdrawal application layer (PR 799):
--   1. Verifying a payout destination must be bound to the destination the operator actually reviewed. The 0202 and 0207
--      verify functions verify whatever fingerprint is current at execution time, so a holder who changes the destination
--      after the operator loaded the list would get the replacement verified. New *reviewed* functions take the expected
--      fingerprint and refuse a stale review; the old ones lose their service_role grant (nothing can call them).
--   2. The application layer cannot read the fund-hold gate (0188 revokes it from service_role on purpose). A
--      security-definer read function returns only the flags the panels need.
--   3. The queues of destinations waiting for verification were computed in the application after a row limit, so verified
--      rows could crowd out newer unverified ones. The filter now lives in SQL, before the limit.
-- Everything stays server-only (service_role). No table changes and no data changes; nothing is turned on.

-- 1. Reviewed verification: wallet destinations.
create function public.verify_reviewed_wallet_payout_destination_server(
  p_actor_id uuid, p_user_id uuid, p_expected_fingerprint text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_fp text;
begin
  perform public._wallet_withdrawal_assert_operator(p_actor_id);
  if p_actor_id = p_user_id then raise exception 'WITHDRAWAL_SELF_REVIEW'; end if;
  if nullif(trim(p_note), '') is null or length(trim(p_note)) < 10 then raise exception 'WITHDRAWAL_REASON_REQUIRED'; end if;
  if nullif(trim(p_expected_fingerprint), '') is null then raise exception 'WITHDRAWAL_INVALID'; end if;
  select destination_fingerprint into v_fp from public.wallet_payout_destinations where user_id = p_user_id for update;
  if v_fp is null then raise exception 'WITHDRAWAL_DESTINATION_REQUIRED'; end if;
  if v_fp is distinct from p_expected_fingerprint then raise exception 'WITHDRAWAL_DESTINATION_CHANGED'; end if;
  update public.wallet_payout_destinations
    set verified_at = now(), verified_by = p_actor_id, verified_fingerprint = v_fp, verification_note = trim(p_note)
    where user_id = p_user_id;
  insert into public.investment_audit_log(actor_id, action, entity, entity_id, new_value)
    values (p_actor_id, 'verify_wallet_payout_destination', 'wallet_payout_destinations', null,
      jsonb_build_object('user_id', p_user_id, 'destination_fingerprint', v_fp, 'note', trim(p_note)));
end $$;

-- Investment destinations (0202).
create function public.verify_reviewed_payout_destination_server(
  p_actor_user_id uuid, p_participant_user_id uuid, p_expected_fingerprint text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare v_fp text;
begin
  if not exists (
    select 1 from public.investment_participant_profiles
    where user_id = p_actor_user_id and investment_role in ('SUPER_ADMIN','FINANCE_ADMIN')
  ) then raise exception 'not authorized'; end if;
  if p_actor_user_id = p_participant_user_id then raise exception 'cannot verify own destination'; end if;
  if nullif(trim(p_note),'') is null or length(trim(p_note)) < 10 then raise exception 'verification note required'; end if;
  if nullif(trim(p_expected_fingerprint),'') is null then raise exception 'reviewed destination required'; end if;

  select payout_destination_fingerprint into v_fp
  from public.investment_participant_profiles where user_id = p_participant_user_id for update;
  if nullif(trim(v_fp),'') is null then raise exception 'no payout destination registered'; end if;
  if v_fp is distinct from p_expected_fingerprint then raise exception 'payout destination changed'; end if;

  update public.investment_participant_profiles
  set payout_destination_verified_at = now(),
      payout_destination_verified_by = p_actor_user_id,
      payout_destination_verified_fingerprint = v_fp
  where user_id = p_participant_user_id;

  insert into public.investment_audit_log(actor_id,action,entity,entity_id,new_value)
  select p_actor_user_id,'verify_payout_destination','investment_participant_profiles',id,
    jsonb_build_object('destination_fingerprint',v_fp,'note',trim(p_note))
  from public.investment_participant_profiles where user_id = p_participant_user_id;
end $$;

-- 2. Status read for the application layer.
create function public.get_wallet_withdrawal_status_server()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'gate_enabled', g.enabled,
    'require_separate_payer', g.require_separate_payer,
    'reason', g.reason,
    'changed_at', g.changed_at,
    'hold_gate_enabled', coalesce((select h.enabled from public.wallet_fund_hold_gate_v2 h limit 1), false),
    'policy_enforced', coalesce((select p.enforced from public.investment_withdrawal_policy p where p.singleton), false))
  from public.wallet_withdrawal_gate g where g.singleton;
$$;

-- 3. Pending-verification queues, filtered in SQL before the limit.
create function public.list_pending_wallet_payout_destinations_server(p_limit integer default 200)
returns table (user_id uuid, destination_masked text, destination_fingerprint text, changed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then raise exception 'WITHDRAWAL_INVALID'; end if;
  return query
    select d.user_id, d.destination_masked, d.destination_fingerprint, d.changed_at
    from public.wallet_payout_destinations d
    where d.verified_fingerprint is distinct from d.destination_fingerprint
    order by d.changed_at, d.user_id
    limit p_limit;
end $$;

create function public.list_pending_payout_destinations_server(p_limit integer default 200)
returns table (user_id uuid, kyc_status text, bank_account_masked text, payout_destination_fingerprint text, payout_destination_changed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then raise exception 'invalid limit'; end if;
  return query
    select p.user_id, p.kyc_status, p.bank_account_masked, p.payout_destination_fingerprint, p.payout_destination_changed_at
    from public.investment_participant_profiles p
    where nullif(trim(p.payout_destination_fingerprint), '') is not null
      and p.payout_destination_verified_fingerprint is distinct from p.payout_destination_fingerprint
    order by p.payout_destination_changed_at nulls first, p.user_id
    limit p_limit;
end $$;

-- 4. Privileges: server-only. The unbound verify functions can no longer be executed by anyone.
revoke all on function public.verify_reviewed_wallet_payout_destination_server(uuid, uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.verify_reviewed_payout_destination_server(uuid, uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.get_wallet_withdrawal_status_server() from public, anon, authenticated, service_role;
revoke all on function public.list_pending_wallet_payout_destinations_server(integer) from public, anon, authenticated, service_role;
revoke all on function public.list_pending_payout_destinations_server(integer) from public, anon, authenticated, service_role;
grant execute on function public.verify_reviewed_wallet_payout_destination_server(uuid, uuid, text, text) to service_role;
grant execute on function public.verify_reviewed_payout_destination_server(uuid, uuid, text, text) to service_role;
grant execute on function public.get_wallet_withdrawal_status_server() to service_role;
grant execute on function public.list_pending_wallet_payout_destinations_server(integer) to service_role;
grant execute on function public.list_pending_payout_destinations_server(integer) to service_role;

revoke all on function public.verify_wallet_payout_destination_server(uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.verify_payout_destination_server(uuid, uuid, text) from public, anon, authenticated, service_role;
