-- Behaviour proof for migration 0196 (installment-by-installment usury review). Disposable database only, after all
-- migrations. Everything is rolled back. The review must DETECT only: no installment, loan or ledger row may change.
\set ON_ERROR_STOP on
begin;
do $g$ begin
  if current_setting('ctg.financial_test_target', true) is distinct from 'local-ephemeral-supabase' then
    raise exception 'FINANCIAL_TEST_TARGET_REQUIRED';
  end if;
end $g$;

create function pg_temp.uid(n integer) returns uuid language sql as $$ select ('38000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.expect(p_got text, p_want text, p_what text) returns void language plpgsql as $$
begin if p_got is distinct from p_want then raise exception 'FAILED %: expected %, got %', p_what, p_want, p_got; end if; end $$;

insert into auth.users(id, email) select pg_temp.uid(n), 'usury' || n || '@example.test' from generate_series(0, 3) n;
insert into public.profiles(id, email) select pg_temp.uid(n), 'usury' || n || '@example.test' from generate_series(0, 3) n on conflict do nothing;
update public.profiles set role = 'admin' where id = pg_temp.uid(0);
insert into private.ctg_superadmin_owner(singleton, user_id) values (true, pg_temp.uid(0)) on conflict do nothing;
insert into public.investment_participant_profiles(user_id, investment_role) values (pg_temp.uid(0), 'SUPER_ADMIN')
  on conflict (user_id) do update set investment_role = 'SUPER_ADMIN';

-- Loans are inserted directly (the review only reads them). Loan A: 50 M COP (band 25-120 SMMLV), accepted in October.
-- Loan B: 100,000 COP (band up to 6 SMMLV). Loan C: still awaiting payment, must be ignored.
create function pg_temp.loan(n integer, amount bigint, st text, accepted timestamptz) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into public.pisao_loans(id, user_id, amount_cop, term_months, status, payment_reference, contract_version, contract_sha256,
    contract_snapshot, accepted_at, expires_at, idempotency_key, proof_storage_path, received_amount_cop, confirmed_by, confirmed_at)
  values (v_id, pg_temp.uid(n), amount, 12, st, 'PISAO-' || upper(substr(md5(v_id::text), 1, 8)), 'vtest', repeat('a', 64), repeat('x', 300),
    accepted, accepted + interval '48 hours', 'usury-key-' || n,
    case when st = 'AWAITING_PAYMENT' then null else 'p/' || n end,
    case when st in ('ACTIVE', 'COMPLETED') then amount end, case when st in ('ACTIVE', 'COMPLETED') then pg_temp.uid(0) end,
    case when st in ('ACTIVE', 'COMPLETED') then accepted end);
  return v_id;
end $$;
create function pg_temp.inst(p_loan uuid, m integer, p_end date, bal bigint, st text) returns void language sql as $$
  insert into public.pisao_loan_installments(loan_id, month_no, period_end, due_date, opening_balance_cop, interest_cop, principal_cop, status, paid_at, paid_by)
  values (p_loan, m, p_end, p_end + 5, bal, (bal * 3 + 50) / 100, 0, st,
          case when st = 'PAID' then now() end, case when st = 'PAID' then pg_temp.uid(0) end);
$$;

do $$
declare
  a uuid := pg_temp.uid(0); la uuid; lb uuid; lc uuid; r jsonb; before_inst text; before_loans text; rev public.pisao_usury_reviews;
begin
  la := pg_temp.loan(1, 50000000, 'ACTIVE', '2026-10-05 12:00-05');
  lb := pg_temp.loan(2, 100000, 'ACTIVE', '2026-10-05 12:00-05');
  lc := pg_temp.loan(3, 50000000, 'AWAITING_PAYMENT', '2026-10-05 12:00-05');
  perform pg_temp.inst(la, 1, '2026-11-05', 50000000, 'PAID');      -- November ceiling is fine
  perform pg_temp.inst(la, 2, '2026-10-31', 50000000, 'PAID');      -- October: large band ceiling 42.35 % -> excess, already paid
  perform pg_temp.inst(la, 3, '2026-10-20', 50000000, 'PENDING');   -- October, still pending -> reduce before paying
  perform pg_temp.inst(la, 4, '2026-09-30', 50000000, 'PAID');      -- no certification for September -> uncovered, not excess
  perform pg_temp.inst(la, 5, '2027-03-01', 50000000, 'PENDING');   -- future period: not judged yet
  perform pg_temp.inst(lb, 1, '2026-10-31', 100000, 'PAID');        -- small band ceiling 90 %: fine
  perform pg_temp.inst(lc, 1, '2026-10-31', 50000000, 'PENDING');   -- loan not active: ignored

  -- No certification at all: nothing can be judged, everything due is reported as uncovered.
  perform pg_temp.expect(public.run_pisao_usury_review_server(a)->>'installmentsWithExcess', '0', 'no certification, no excess');
  perform pg_temp.expect(public.run_pisao_usury_review_server(a)->>'uncovered', '5', 'no certification, all uncovered');

  -- October: large band below the agreed rate. November: everything above it.
  perform public.record_pisao_rate_certification_server(a, '2026-10-01', '2026-10-31', 'synthetic-oct', 1750905, 9000, 6000, 4235, 'disposable database test');
  before_inst := (select string_agg(i::text, '|' order by loan_id, month_no) from public.pisao_loan_installments i);
  before_loans := (select string_agg(l::text, '|' order by id) from public.pisao_loans l);
  select * into rev from public.pisao_usury_reviews order by seq desc limit 1;
  perform pg_temp.expect(rev.triggered_by, 'CERTIFICATION', 'recording a certification runs the review');
  perform pg_temp.expect(rev.installments_with_excess::text, '2', 'two installments over the ceiling');
  perform pg_temp.expect(rev.reduce_total_cop::text, (1500000 - 1493190)::text, 'pending excess = 6,810');
  perform pg_temp.expect(rev.refund_total_cop::text, (1500000 - 1493190)::text, 'paid excess = 6,810');
  perform pg_temp.expect(rev.loans_checked::text, '2', 'only active/completed loans');
  perform pg_temp.expect(rev.installments_uncovered::text, '2', 'September and November have no October certificate');

  perform public.record_pisao_rate_certification_server(a, '2026-11-01', '2026-11-30', 'synthetic-nov', 1750905, 9000, 6000, 4373, 'disposable database test');
  select * into rev from public.pisao_usury_reviews order by seq desc limit 1;
  perform pg_temp.expect(rev.installments_with_excess::text, '2', 'October excess persists after the November certificate');
  perform pg_temp.expect(rev.installments_uncovered::text, '1', 'only September remains uncovered');
  perform pg_temp.expect((select count(*)::text from public.pisao_usury_findings where review_seq = rev.seq and action = 'REFUND_OR_APPLY_TO_PRINCIPAL' and excess_cop = 6810 and allowed_interest_cop = 1493190), '1', 'paid finding');
  perform pg_temp.expect((select count(*)::text from public.pisao_usury_findings where review_seq = rev.seq and action = 'REDUCE_BEFORE_PAYMENT' and loan_id = la and month_no = 3), '1', 'pending finding');

  -- A ceiling at the agreed rate never produces an excess (no rounding noise).
  perform public.record_pisao_rate_certification_server(a, '2026-12-01', '2026-12-31', 'synthetic-dec', 1750905, 4258, 4258, 4258, 'disposable database test');
  perform pg_temp.inst(la, 6, '2026-12-10', 50000000, 'PENDING');
  perform pg_temp.expect(public.run_pisao_usury_review_server(a)->>'installmentsWithExcess', '2', 'ceiling = agreed rate gives no new excess');

  -- Detection only: no installment or loan changed, and the findings/reviews are append-only.
  perform pg_temp.expect((select string_agg(i::text, '|' order by loan_id, month_no) from public.pisao_loan_installments i where month_no <> 6), before_inst, 'installments untouched');
  perform pg_temp.expect((select string_agg(l::text, '|' order by id) from public.pisao_loans l), before_loans, 'loans untouched');
  begin delete from public.pisao_usury_findings; raise exception 'FAILED findings deletable'; exception when others then
    perform pg_temp.expect(sqlerrm, 'PISAO_USURY_APPEND_ONLY', 'findings append-only'); end;
  begin update public.pisao_usury_reviews set loans_checked = 0; raise exception 'FAILED reviews editable'; exception when others then
    perform pg_temp.expect(sqlerrm, 'PISAO_USURY_APPEND_ONLY', 'reviews append-only'); end;

  -- Only SUPER_ADMIN may run it by hand.
  begin perform public.run_pisao_usury_review_server(pg_temp.uid(1)); raise exception 'FAILED non-admin ran review'; exception when others then
    perform pg_temp.expect(sqlerrm, 'ADMIN_ACTOR_FORBIDDEN', 'forbidden for non-admin'); end;
end $$;
rollback;
\echo PISAO usury review database test passed
