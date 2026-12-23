-- 0191: PISAO mutuo — closed offer, aggregate limits and usury ceiling (conditions 2, 3, 7 and 8 of the legal opinion).
-- New requests only. Existing loans, proofs, confirmations and schedules are not touched.
-- Fail-closed: after this migration nobody can start a new request until a SUPER_ADMIN records the current rate
-- certification and invites the lender.

create table public.pisao_loan_invitations (
  user_id uuid primary key references auth.users(id) on delete restrict,
  invited_by uuid not null references auth.users(id),
  reason text not null check (length(btrim(reason)) between 10 and 500),
  invited_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id),
  check ((revoked_at is null) = (revoked_by is null))
);

create table public.pisao_rate_certifications (
  seq bigint generated always as identity primary key,
  id uuid not null unique default gen_random_uuid(),
  valid_from date not null,
  valid_to date not null,
  resolution text not null check (length(btrim(resolution)) between 3 and 120),
  smmlv_cop bigint not null check (smmlv_cop between 1000000 and 10000000),
  -- Usury ceilings (effective annual, basis points) for productive credit, by amount in monthly minimum wages.
  ceiling_up_to_6_bp integer not null check (ceiling_up_to_6_bp between 100 and 20000),
  ceiling_up_to_25_bp integer not null check (ceiling_up_to_25_bp between 100 and 20000),
  ceiling_up_to_120_bp integer not null check (ceiling_up_to_120_bp between 100 and 20000),
  reason text not null check (length(btrim(reason)) between 10 and 500),
  recorded_by uuid not null references auth.users(id),
  recorded_at timestamptz not null default now(),
  check (valid_to >= valid_from and valid_to - valid_from <= 100)
);

create function public.pisao_rate_certifications_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'PISAO_RATE_CERTIFICATIONS_APPEND_ONLY';
end $$;
create trigger pisao_rate_certifications_no_change before update or delete on public.pisao_rate_certifications
  for each row execute function public.pisao_rate_certifications_append_only();

alter table public.pisao_loan_invitations enable row level security;
alter table public.pisao_rate_certifications enable row level security;
revoke all on public.pisao_loan_invitations from public, anon, authenticated, service_role;
revoke all on public.pisao_rate_certifications from public, anon, authenticated, service_role;
grant select on public.pisao_loan_invitations to service_role;
grant select on public.pisao_rate_certifications to service_role;

create function public.set_pisao_loan_invitation_server(
  p_actor_user_id uuid, p_user_id uuid, p_invited boolean, p_reason text
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if p_user_id is null or p_invited is null then raise exception 'PISAO_INVITATION_INVALID'; end if;
  if length(btrim(coalesce(p_reason, ''))) not between 10 and 500 then raise exception 'PISAO_SETTINGS_REASON_REQUIRED'; end if;
  if p_invited then
    if not exists (select 1 from public.profiles p where p.id = p_user_id) then raise exception 'PISAO_NOT_FOUND'; end if;
    insert into public.pisao_loan_invitations(user_id, invited_by, reason) values (p_user_id, p_actor_user_id, btrim(p_reason))
    on conflict (user_id) do update set invited_by = excluded.invited_by, reason = excluded.reason,
      invited_at = now(), revoked_at = null, revoked_by = null;
  else
    update public.pisao_loan_invitations set revoked_at = now(), revoked_by = p_actor_user_id
    where user_id = p_user_id and revoked_at is null;
    if not found then raise exception 'PISAO_NOT_FOUND'; end if;
  end if;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, case when p_invited then 'invite_pisao_lender' else 'revoke_pisao_lender' end,
          'pisao_loan_invitations', p_user_id, jsonb_build_object('reason', btrim(p_reason)));
  return jsonb_build_object('userId', p_user_id, 'invited', p_invited);
end $$;

create function public.record_pisao_rate_certification_server(
  p_actor_user_id uuid, p_valid_from date, p_valid_to date, p_resolution text, p_smmlv_cop bigint,
  p_ceiling_up_to_6_bp integer, p_ceiling_up_to_25_bp integer, p_ceiling_up_to_120_bp integer, p_reason text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_seq bigint; v_id uuid;
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  if length(btrim(coalesce(p_reason, ''))) not between 10 and 500 then raise exception 'PISAO_SETTINGS_REASON_REQUIRED'; end if;
  insert into public.pisao_rate_certifications(valid_from, valid_to, resolution, smmlv_cop,
    ceiling_up_to_6_bp, ceiling_up_to_25_bp, ceiling_up_to_120_bp, reason, recorded_by)
  values (p_valid_from, p_valid_to, btrim(p_resolution), p_smmlv_cop,
    p_ceiling_up_to_6_bp, p_ceiling_up_to_25_bp, p_ceiling_up_to_120_bp, btrim(p_reason), p_actor_user_id)
  returning seq, id into v_seq, v_id;
  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor_user_id, 'record_pisao_rate_certification', 'pisao_rate_certifications', v_id,
          jsonb_build_object('seq', v_seq, 'valid_from', p_valid_from, 'valid_to', p_valid_to, 'resolution', btrim(p_resolution),
                             'ceilings_bp', jsonb_build_array(p_ceiling_up_to_6_bp, p_ceiling_up_to_25_bp, p_ceiling_up_to_120_bp)));
  return jsonb_build_object('seq', v_seq);
end $$;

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
  -- 3 % monthly is 42.576 % effective annual, rounded up to 4258 basis points.
  if v_ceiling is null or v_ceiling < 4258 then raise exception 'PISAO_RATE_ABOVE_LIMIT'; end if;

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

revoke all on function public.pisao_rate_certifications_append_only() from public, anon, authenticated, service_role;
revoke all on function public.set_pisao_loan_invitation_server(uuid, uuid, boolean, text) from public, anon, authenticated, service_role;
revoke all on function public.record_pisao_rate_certification_server(uuid, date, date, text, bigint, integer, integer, integer, text) from public, anon, authenticated, service_role;
revoke all on function public.create_pisao_loan_server(uuid, bigint, integer, text, text, text, text, text, text, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.set_pisao_loan_invitation_server(uuid, uuid, boolean, text) to service_role;
grant execute on function public.record_pisao_rate_certification_server(uuid, date, date, text, bigint, integer, integer, integer, text) to service_role;
grant execute on function public.create_pisao_loan_server(uuid, bigint, integer, text, text, text, text, text, text, timestamptz) to service_role;
