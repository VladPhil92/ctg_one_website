-- Behaviour proof for migration 0219 (rate by term: 12 m 3 %, 24 m 2.6 %, 36 m 2.3 % monthly).
-- Disposable database only, after all migrations. Everything is rolled back.
\set ON_ERROR_STOP on
begin;
do $g$ begin
  if current_setting('ctg.financial_test_target', true) is distinct from 'local-ephemeral-supabase' then
    raise exception 'FINANCIAL_TEST_TARGET_REQUIRED';
  end if;
end $g$;

create function pg_temp.uid(n integer) returns uuid language sql as $$ select ('38000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.ask(n integer, amount bigint, term integer, k text) returns text language plpgsql as $$
begin
  perform public.create_pisao_loan_server(pg_temp.uid(n), amount, term, 'vtest', repeat('a', 64), repeat('x', 300),
    '127.0.0.1', k, 'PISAO-' || upper(substr(md5(k), 1, 8)), now());
  return 'ok';
exception when others then return sqlerrm;
end $$;
create function pg_temp.expect(p_got text, p_want text, p_what text) returns void language plpgsql as $$
begin if p_got is distinct from p_want then raise exception 'FAILED %: expected %, got %', p_what, p_want, p_got; end if; end $$;

insert into auth.users(id, email) select pg_temp.uid(n), 'rate' || n || '@example.test' from generate_series(0, 3) n;
insert into public.profiles(id, email) select pg_temp.uid(n), 'rate' || n || '@example.test' from generate_series(0, 3) n on conflict do nothing;
insert into private.verified_identity_people(fingerprint, user_id)
  select lpad(to_hex(2000 + n), 64, '0'), pg_temp.uid(n) from generate_series(1, 3) n;
update public.profiles set kyc_status = 'verified' where id in (select pg_temp.uid(n) from generate_series(1, 3) n);
update public.profiles set role = 'admin' where id = pg_temp.uid(0);
insert into private.ctg_superadmin_owner(singleton, user_id) values (true, pg_temp.uid(0));
insert into public.investment_participant_profiles(user_id, investment_role) values (pg_temp.uid(0), 'SUPER_ADMIN')
  on conflict (user_id) do update set investment_role = 'SUPER_ADMIN';
update public.pisao_loan_settings set enabled = true, approved_contract_version = 'vtest', reason = 'disposable database test';
delete from public.pisao_loan_invitations;

do $$
declare a uuid := pg_temp.uid(0); today date := (now() at time zone 'America/Bogota')::date; n integer; v_id uuid; v_inst record;
begin
  -- Helper functions: rates, effective annual equivalents and exact integer interest.
  if (select array[public._pisao_rate_bp_for_term(12), public._pisao_rate_bp_for_term(24), public._pisao_rate_bp_for_term(36)]) <> array[300, 260, 230] then
    raise exception 'rates by term';
  end if;
  if (select array[public._pisao_effective_annual_bp_for_term(12), public._pisao_effective_annual_bp_for_term(24), public._pisao_effective_annual_bp_for_term(36)]) <> array[4258, 3608, 3138] then
    raise exception 'effective annual by term';
  end if;
  if public._pisao_monthly_interest(1000000, 300) <> 30000 or public._pisao_monthly_interest(1000000, 260) <> 26000
     or public._pisao_monthly_interest(1000000, 230) <> 23000 or public._pisao_monthly_interest(50, 260) <> 1
     or public._pisao_monthly_interest(19, 260) <> 0 or public._pisao_monthly_interest(20, 260) <> 1
     or public._pisao_monthly_interest(10000000, 230) <> 230000 then
    raise exception 'interest rounding';
  end if;

  for n in 1..3 loop perform public.set_pisao_loan_invitation_server(a, pg_temp.uid(n), true, 'disposable database test'); end loop;

  -- Ceiling of 40,00 % E.A. in the large band: the 12 month rate (42,58 %) no longer fits; 24 and 36 months do.
  perform public.record_pisao_rate_certification_server(a, today, today, 'synthetic', 1000000, 9000, 6000, 4000, 'disposable database test');
  perform pg_temp.expect(pg_temp.ask(1, 30000000, 12, 'rate-key-12a'), 'PISAO_RATE_ABOVE_LIMIT', '12 months blocked at 40,00 %');
  perform pg_temp.expect(pg_temp.ask(1, 30000000, 24, 'rate-key-24a'), 'ok', '24 months fits under 40,00 %');
  perform pg_temp.expect(pg_temp.ask(1, 30000000, 36, 'rate-key-36a'), 'ok', '36 months fits under 40,00 %');
  perform pg_temp.expect(pg_temp.ask(1, 30000000, 18, 'rate-key-18a'), 'PISAO_TERM_INVALID', 'term without a rate');
  if (select array_agg(monthly_rate_bp order by term_months) from public.pisao_loans where user_id = pg_temp.uid(1)) <> array[260, 230] then
    raise exception 'rate stored on the loan';
  end if;

  -- Ceiling of 32,00 %: only 36 months (31,38 %) fits.
  perform public.record_pisao_rate_certification_server(a, today, today, 'synthetic 2', 1000000, 9000, 6000, 3200, 'disposable database test');
  perform pg_temp.expect(pg_temp.ask(2, 30000000, 24, 'rate-key-24b'), 'PISAO_RATE_ABOVE_LIMIT', '24 months blocked at 32,00 %');
  perform pg_temp.expect(pg_temp.ask(2, 30000000, 36, 'rate-key-36b'), 'ok', '36 months fits at 32,00 %');
  -- Ceiling of 31,00 %: nothing fits.
  perform public.record_pisao_rate_certification_server(a, today, today, 'synthetic 3', 1000000, 9000, 6000, 3100, 'disposable database test');
  perform pg_temp.expect(pg_temp.ask(3, 30000000, 36, 'rate-key-36c'), 'PISAO_RATE_ABOVE_LIMIT', '36 months blocked at 31,00 %');

  -- The trigger (first) and the constraint (second line of defense) reject a rate that does not belong to the term.
  begin
    insert into public.pisao_loans(user_id, amount_cop, term_months, payment_reference, contract_version, contract_sha256,
      contract_snapshot, accepted_at, expires_at, idempotency_key, monthly_rate_bp)
    values (pg_temp.uid(3), 1000000, 24, 'PISAO-ZZZZZZZZ', 'vtest', repeat('a', 64), repeat('x', 300), now(), now() + interval '1 day', 'rate-bad-1', 300);
    raise exception 'trigger missed';
  exception when others then if sqlerrm <> 'PISAO_RATE_TERM_MISMATCH' then raise; end if; end;
  begin
    insert into public.pisao_loans(user_id, amount_cop, term_months, payment_reference, contract_version, contract_sha256,
      contract_snapshot, accepted_at, expires_at, idempotency_key, monthly_rate_bp)
    values (pg_temp.uid(3), 1000000, 12, 'PISAO-YYYYYYYY', 'vtest', repeat('a', 64), repeat('x', 300), now(), now() + interval '1 day', 'rate-bad-2', 250);
    raise exception 'constraint missed';
  exception when others then if sqlerrm <> 'PISAO_RATE_TERM_MISMATCH' and sqlstate <> '23514' then raise; end if; end;

  -- Schedule generated at activation uses the loan's own rate: 24 months at 2,6 % on 30.000.000 → 780.000 per month.
  select id into v_id from public.pisao_loans where user_id = pg_temp.uid(1) and term_months = 24;
  update public.pisao_loans set status = 'PAYMENT_SUBMITTED', proof_storage_path = 'p/rate', proof_sha256 = repeat('b', 64),
    proof_mime = 'image/png', proof_original_name = 'x.png', proof_submitted_at = now() where id = v_id;
  perform public.confirm_pisao_loan_payment_server(a, v_id, 30000000, 'disposable database test');
  for v_inst in select month_no, opening_balance_cop, interest_cop from public.pisao_loan_installments where loan_id = v_id order by month_no loop
    if v_inst.interest_cop <> (v_inst.opening_balance_cop * 260 + 5000) / 10000 then raise exception 'interest at 2.6 %% month %', v_inst.month_no; end if;
  end loop;
  if (select interest_cop from public.pisao_loan_installments where loan_id = v_id and month_no = 1) <> 780000 then raise exception 'first interest'; end if;
  if (select count(*) from public.pisao_loan_installments where loan_id = v_id) <> 24 then raise exception 'installments'; end if;

  -- An already signed loan keeps 3 %: legacy rows (rate 300 on a 24 month loan, inserted before 0219) stay valid on update.
  alter table public.pisao_loans disable trigger pisao_loans_rate_for_term;
  insert into public.pisao_loans(user_id, amount_cop, term_months, payment_reference, contract_version, contract_sha256,
    contract_snapshot, accepted_at, expires_at, idempotency_key, monthly_rate_bp)
  values (pg_temp.uid(3), 1000000, 24, 'PISAO-LEGACY01', 'vtest', repeat('a', 64), repeat('x', 300), now(), now() + interval '1 day', 'rate-legacy', 300)
  returning id into v_id;
  alter table public.pisao_loans enable trigger pisao_loans_rate_for_term;
  update public.pisao_loans set updated_at = now() where id = v_id;
  update public.pisao_loans set status = 'PAYMENT_SUBMITTED', proof_storage_path = 'p/legacy', proof_sha256 = repeat('c', 64),
    proof_mime = 'image/png', proof_original_name = 'x.png', proof_submitted_at = now() where id = v_id;
  perform public.confirm_pisao_loan_payment_server(a, v_id, 1000000, 'disposable database test');
  if (select interest_cop from public.pisao_loan_installments where loan_id = v_id and month_no = 1) <> 30000 then raise exception 'legacy loan keeps 3 %%'; end if;

  if has_function_privilege('authenticated', 'public._pisao_monthly_interest(bigint,integer)', 'execute')
     or has_function_privilege('service_role', 'public._pisao_rate_bp_for_term(integer)', 'execute') then raise exception 'exposed'; end if;
end $$;
rollback;
select 'PISAO_RATE_BY_TERM_DB_TEST_OK' as result;
