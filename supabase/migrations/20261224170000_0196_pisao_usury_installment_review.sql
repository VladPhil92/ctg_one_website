-- 0196: PISAO mutuo — installment-by-installment usury review for contracts already signed (legal opinion, point 5.4).
-- DETECTION ONLY. It reads loans and schedules and writes review snapshots; it never edits an installment, never marks
-- anything paid, never moves money and never touches Saldo CTG. Reducing or refunding an excess is a human decision.
--
-- Rule applied (assumption flagged for the lawyer): each installment is judged against the ceiling certified for its
-- productive-credit band on the day its interest period closes (period_end). The band comes from the loan amount and the
-- minimum wage of the certification valid when the contract was accepted (fallback: the installment's own certification).
-- Installments whose period closed with no certification on file are reported as "uncovered", never silently passed.

create table public.pisao_usury_reviews (
  seq bigint generated always as identity primary key,
  id uuid not null unique default gen_random_uuid(),
  triggered_by text not null check (triggered_by in ('CERTIFICATION', 'MANUAL')),
  certification_seq bigint,
  as_of date not null,
  loans_checked integer not null check (loans_checked >= 0),
  installments_checked integer not null check (installments_checked >= 0),
  installments_uncovered integer not null check (installments_uncovered >= 0),
  installments_with_excess integer not null check (installments_with_excess >= 0),
  reduce_total_cop bigint not null check (reduce_total_cop >= 0),
  refund_total_cop bigint not null check (refund_total_cop >= 0),
  run_by uuid not null references auth.users(id),
  run_at timestamptz not null default now()
);

create table public.pisao_usury_findings (
  id uuid primary key default gen_random_uuid(),
  review_seq bigint not null references public.pisao_usury_reviews(seq) on delete restrict,
  loan_id uuid not null references public.pisao_loans(id) on delete restrict,
  month_no integer not null check (month_no between 1 and 36),
  period_end date not null,
  installment_status text not null check (installment_status in ('PENDING', 'PAID')),
  certification_seq bigint not null,
  ceiling_bp integer not null check (ceiling_bp > 0),
  opening_balance_cop bigint not null check (opening_balance_cop >= 0),
  agreed_interest_cop bigint not null check (agreed_interest_cop >= 0),
  allowed_interest_cop bigint not null check (allowed_interest_cop >= 0),
  excess_cop bigint not null check (excess_cop > 0),
  -- PENDING: reduce the installment before it is collected. PAID: return it or apply it to principal.
  action text not null check (action in ('REDUCE_BEFORE_PAYMENT', 'REFUND_OR_APPLY_TO_PRINCIPAL')),
  unique (review_seq, loan_id, month_no)
);
create index pisao_usury_findings_review_idx on public.pisao_usury_findings(review_seq);

create function public.pisao_usury_append_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'PISAO_USURY_APPEND_ONLY';
end $$;
create trigger pisao_usury_reviews_no_change before update or delete on public.pisao_usury_reviews
  for each row execute function public.pisao_usury_append_only();
create trigger pisao_usury_findings_no_change before update or delete on public.pisao_usury_findings
  for each row execute function public.pisao_usury_append_only();

alter table public.pisao_usury_reviews enable row level security;
alter table public.pisao_usury_findings enable row level security;
revoke all on public.pisao_usury_reviews from public, anon, authenticated, service_role;
revoke all on public.pisao_usury_findings from public, anon, authenticated, service_role;
grant select on public.pisao_usury_reviews to service_role;
grant select on public.pisao_usury_findings to service_role;

-- Highest interest allowed for one month on this balance under an effective-annual ceiling:
-- balance * ((1 + ceiling)^(1/12) - 1), exact decimal arithmetic, rounded half up to whole pesos.
create function public._pisao_usury_allowed_interest(p_opening_cop bigint, p_ceiling_bp integer)
returns bigint language sql immutable set search_path = '' as $$
  select round(p_opening_cop::numeric * (power(1 + p_ceiling_bp::numeric / 10000, 1::numeric / 12) - 1))::bigint;
$$;

create function public._pisao_run_usury_review(p_actor uuid, p_trigger text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'America/Bogota')::date;
  v_review public.pisao_usury_reviews;
  v_loans integer; v_checked integer; v_uncovered integer; v_excess integer; v_reduce bigint; v_refund bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('pisao_usury_review', 0));
  drop table if exists pg_temp.pisao_usury_scan;
  create temp table pisao_usury_scan on commit drop as
  select i.loan_id, i.month_no, i.period_end, i.status as installment_status, i.opening_balance_cop,
         i.interest_cop as agreed_interest_cop, c.seq as certification_seq, x.ceiling_bp
  from public.pisao_loan_installments i
  join public.pisao_loans l on l.id = i.loan_id and l.status in ('ACTIVE', 'COMPLETED')
  left join lateral (
    select * from public.pisao_rate_certifications c
    where i.period_end between c.valid_from and c.valid_to order by c.seq desc limit 1
  ) c on true
  left join lateral (
    select s.smmlv_cop from public.pisao_rate_certifications s
    where (l.accepted_at at time zone 'America/Bogota')::date between s.valid_from and s.valid_to
    order by s.seq desc limit 1
  ) a on true
  left join lateral (
    select case
      when c.seq is null then null
      when l.amount_cop <= 6 * coalesce(a.smmlv_cop, c.smmlv_cop) then c.ceiling_up_to_6_bp
      when l.amount_cop <= 25 * coalesce(a.smmlv_cop, c.smmlv_cop) then c.ceiling_up_to_25_bp
      when l.amount_cop <= 120 * coalesce(a.smmlv_cop, c.smmlv_cop) then c.ceiling_up_to_120_bp
    end as ceiling_bp
  ) x on true
  where i.period_end <= v_today;

  select count(distinct loan_id), count(*), count(*) filter (where ceiling_bp is null)
    into v_loans, v_checked, v_uncovered from pg_temp.pisao_usury_scan;

  -- 3 % monthly is 42.576 % effective annual, rounded up to 4258 basis points (same rule as 0191): a ceiling at or
  -- above it can never produce an excess, so rounding noise is not reported.
  drop table if exists pg_temp.pisao_usury_hits;
  create temp table pisao_usury_hits on commit drop as
  select s.*, public._pisao_usury_allowed_interest(s.opening_balance_cop, s.ceiling_bp) as allowed_interest_cop
  from pg_temp.pisao_usury_scan s where s.ceiling_bp is not null and s.ceiling_bp < 4258;
  delete from pg_temp.pisao_usury_hits where agreed_interest_cop <= allowed_interest_cop;

  select count(*), coalesce(sum(agreed_interest_cop - allowed_interest_cop) filter (where installment_status = 'PENDING'), 0),
         coalesce(sum(agreed_interest_cop - allowed_interest_cop) filter (where installment_status = 'PAID'), 0)
    into v_excess, v_reduce, v_refund from pg_temp.pisao_usury_hits;

  insert into public.pisao_usury_reviews(triggered_by, certification_seq, as_of, loans_checked, installments_checked,
    installments_uncovered, installments_with_excess, reduce_total_cop, refund_total_cop, run_by)
  values (p_trigger, (select max(seq) from public.pisao_rate_certifications), v_today, v_loans, v_checked,
    v_uncovered, v_excess, v_reduce, v_refund, p_actor)
  returning * into v_review;

  insert into public.pisao_usury_findings(review_seq, loan_id, month_no, period_end, installment_status, certification_seq,
    ceiling_bp, opening_balance_cop, agreed_interest_cop, allowed_interest_cop, excess_cop, action)
  select v_review.seq, h.loan_id, h.month_no, h.period_end, h.installment_status, h.certification_seq, h.ceiling_bp,
    h.opening_balance_cop, h.agreed_interest_cop, h.allowed_interest_cop, h.agreed_interest_cop - h.allowed_interest_cop,
    case when h.installment_status = 'PAID' then 'REFUND_OR_APPLY_TO_PRINCIPAL' else 'REDUCE_BEFORE_PAYMENT' end
  from pg_temp.pisao_usury_hits h;

  insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
  values (p_actor, 'pisao_usury_review', 'pisao_usury_reviews', v_review.id,
          jsonb_build_object('seq', v_review.seq, 'triggered_by', p_trigger, 'installments_with_excess', v_excess,
                             'reduce_total_cop', v_reduce, 'refund_total_cop', v_refund, 'uncovered', v_uncovered));
  return jsonb_build_object('seq', v_review.seq, 'installmentsWithExcess', v_excess, 'reduceTotalCop', v_reduce,
                            'refundTotalCop', v_refund, 'uncovered', v_uncovered);
end $$;

create function public.run_pisao_usury_review_server(p_actor_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._pisao_assert_super_admin(p_actor_user_id);
  return public._pisao_run_usury_review(p_actor_user_id, 'MANUAL');
end $$;

-- Recording a certification now also runs the review. A failure of the review must never block the certification
-- (new contracts depend on it), so it is logged and the panel shows the review as stale until it is run by hand.
create or replace function public.record_pisao_rate_certification_server(
  p_actor_user_id uuid, p_valid_from date, p_valid_to date, p_resolution text, p_smmlv_cop bigint,
  p_ceiling_up_to_6_bp integer, p_ceiling_up_to_25_bp integer, p_ceiling_up_to_120_bp integer, p_reason text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_seq bigint; v_id uuid; v_review jsonb;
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
  begin
    v_review := public._pisao_run_usury_review(p_actor_user_id, 'CERTIFICATION');
  exception when others then
    v_review := null;
    insert into public.admin_audit_log(admin_id, action, target_table, target_id, details)
    values (p_actor_user_id, 'pisao_usury_review_failed', 'pisao_rate_certifications', v_id, jsonb_build_object('error', left(sqlerrm, 200)));
  end;
  return jsonb_build_object('seq', v_seq, 'usuryReview', v_review);
end $$;

revoke all on function public.pisao_usury_append_only() from public, anon, authenticated, service_role;
revoke all on function public._pisao_usury_allowed_interest(bigint, integer) from public, anon, authenticated, service_role;
revoke all on function public._pisao_run_usury_review(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.run_pisao_usury_review_server(uuid) from public, anon, authenticated, service_role;
grant execute on function public.run_pisao_usury_review_server(uuid) to service_role;
grant execute on function public.record_pisao_rate_certification_server(uuid, date, date, text, bigint, integer, integer, integer, text) to service_role;
