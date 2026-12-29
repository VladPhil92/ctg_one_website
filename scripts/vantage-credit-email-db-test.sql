-- Behaviour proof for migration 0205 (Vantage credit email outbox). Disposable database only, after all migrations.
-- Requests are inserted directly (the KYC/document gates belong to 0204 and are not under test here); the status
-- changes go through the same server-only functions the API calls. Everything is rolled back.
\set ON_ERROR_STOP on
begin;
do $g$ begin
  if current_setting('ctg.financial_test_target', true) is distinct from 'local-ephemeral-supabase' then
    raise exception 'FINANCIAL_TEST_TARGET_REQUIRED';
  end if;
end $g$;

create function pg_temp.uid(n integer) returns uuid language sql as $$ select ('4a000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.expect(p_got text, p_want text, p_what text) returns void language plpgsql as $$
begin if p_got is distinct from p_want then raise exception 'FAILED %: expected %, got %', p_what, p_want, p_got; end if; end $$;
create function pg_temp.attempt(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return 'ok'; exception when others then return sqlerrm; end $$;

-- 0 = SUPER_ADMIN, 1 and 2 = applicants.
insert into auth.users(id, email) select pg_temp.uid(n), 'vantage' || n || '@example.test' from generate_series(0, 2) n;
insert into public.profiles(id, email) select pg_temp.uid(n), 'vantage' || n || '@example.test' from generate_series(0, 2) n on conflict do nothing;
update public.profiles set role = 'admin' where id = pg_temp.uid(0);
insert into private.ctg_superadmin_owner(singleton, user_id) values (true, pg_temp.uid(0));
insert into public.investment_participant_profiles(user_id, investment_role) values (pg_temp.uid(0), 'SUPER_ADMIN')
  on conflict (user_id) do update set investment_role = 'SUPER_ADMIN';

select set_config('request.jwt.claim.role', 'service_role', true);

create function pg_temp.request(p_user uuid, p_key text) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.vantage_credit_requests(user_id, full_name, profile_kind, entity, appointed_by_contest, has_other_credits,
    portfolio_purchase_requested, requested_amount_cop, contact_phone, consent_version, consent_sha256, consent_snapshot, idempotency_key)
  values (p_user, 'Persona de Prueba', 'PENSIONADO', 'Colpensiones', null, false, false, 5000000, '3001234567',
    'VANTAGE-CONSENT-v1', repeat('a', 64), repeat('x', 80), p_key)
  returning id into v_id;
  return v_id;
end $$;

create function pg_temp.n(p_request uuid, p_event text, p_audience text) returns text language sql as $$
  select count(*)::text from public.vantage_credit_email_outbox where request_id = p_request and event_type = p_event and audience = p_audience $$;

do $$
declare
  su uuid := pg_temp.uid(0);
  u1 uuid := pg_temp.uid(1);
  u2 uuid := pg_temp.uid(2);
  v_admins integer := (select count(*) from public.investment_participant_profiles a join public.profiles p on p.id = a.user_id and p.role = 'admin' where a.investment_role = 'SUPER_ADMIN');
  r1 uuid := pg_temp.request(pg_temp.uid(1), 'idem-key-0001');
  r2 uuid := pg_temp.request(pg_temp.uid(2), 'idem-key-0002');
  v_claims integer;
  v_a record;
  v_b record;
  v_c record;
begin
  -- A new request queues one receipt for the applicant and one notice for each SUPER_ADMIN.
  perform pg_temp.expect(pg_temp.n(r1, 'REQUESTED', 'APPLICANT'), '1', 'applicant receipt queued');
  perform pg_temp.expect(pg_temp.n(r1, 'REQUESTED', 'ADMIN'), v_admins::text, 'one admin notice per SUPER_ADMIN');
  perform pg_temp.expect((select (count(*) = 1)::text from public.vantage_credit_email_outbox where request_id = r1 and audience = 'ADMIN' and recipient_user_id = su), 'true', 'admin notice goes to the SUPER_ADMIN');
  perform pg_temp.expect((select recipient_user_id::text from public.vantage_credit_email_outbox where request_id = r1 and audience = 'APPLICANT'), u1::text, 'receipt goes to the applicant');

  -- Study progress mails only the applicant, once per state, and replays add nothing.
  perform public.vantage_credit_decide_server(su, r1, 'IN_STUDY', null, 'REF-1');
  perform pg_temp.expect(pg_temp.n(r1, 'IN_STUDY', 'APPLICANT'), '1', 'in-study notice queued');
  perform public.vantage_credit_decide_server(su, r1, 'IN_STUDY', null, 'REF-1');
  perform pg_temp.expect(pg_temp.n(r1, 'IN_STUDY', 'APPLICANT'), '1', 'replayed decision does not duplicate');
  perform pg_temp.expect(pg_temp.attempt(format('select public.vantage_credit_decide_server(%L, %L, %L, %L, %L)', su, r1, 'APPROVED', 'short', null)),
    'VANTAGE_NOTE_REQUIRED', 'a decision still needs its written note');
  perform pg_temp.expect(pg_temp.n(r1, 'APPROVED', 'APPLICANT'), '0', 'failed decision queues nothing');
  perform public.vantage_credit_decide_server(su, r1, 'APPROVED', 'study approved by the lender', null);
  perform pg_temp.expect(pg_temp.n(r1, 'APPROVED', 'APPLICANT'), '1', 'outcome notice queued');
  perform pg_temp.expect((select count(*)::text from public.vantage_credit_email_outbox where request_id = r1), (3 + v_admins)::text, 'received + admin notices + in study + outcome');
  perform pg_temp.expect((select count(*)::text from public.vantage_credit_email_outbox where request_id = r1 and audience = 'ADMIN' and event_type <> 'REQUESTED'), '0', 'admin is only told about new requests');

  -- A request the user cancels themselves never produces a cancellation mail.
  perform public.vantage_credit_cancel_server(u2, r2);
  perform pg_temp.expect((select count(*)::text from public.vantage_credit_email_outbox where request_id = r2), (1 + v_admins)::text, 'cancel adds no mail');
  perform pg_temp.expect(pg_temp.attempt(format($q$insert into public.vantage_credit_email_outbox(request_id, event_type, audience, recipient_user_id) values (%L, 'CANCELLED', 'APPLICANT', %L)$q$, r2, u2)),
    'new row for relation "vantage_credit_email_outbox" violates check constraint "vantage_credit_email_outbox_event_type_check"', 'CANCELLED is not a mailable event');
  perform pg_temp.expect(pg_temp.attempt(format($q$insert into public.vantage_credit_email_outbox(request_id, event_type, audience, recipient_user_id) values (%L, 'IN_STUDY', 'ADMIN', %L)$q$, r1, su)),
    'new row for relation "vantage_credit_email_outbox" violates check constraint "vantage_email_audience_event"', 'admin copies exist only for new requests');
  perform pg_temp.expect(pg_temp.attempt(format($q$insert into public.vantage_credit_email_outbox(request_id, event_type, audience, recipient_user_id) values (%L, 'REQUESTED', 'APPLICANT', %L)$q$, r1, u1)),
    'duplicate key value violates unique constraint "vantage_email_unique_intent"', 'one intent per request, event and recipient');

  -- Worker contract: lease, complete, retry with backoff, terminal failure.
  select count(*) into v_claims from public.claim_vantage_credit_emails(50, 120);
  perform pg_temp.expect(v_claims::text, (4 + 2 * v_admins)::text, 'worker claims every queued intent');
  perform pg_temp.expect((select count(*)::text from public.claim_vantage_credit_emails(50, 120)), '0', 'leased intents are not claimed twice');
  select id, lease_token into v_a from public.vantage_credit_email_outbox where status = 'PROCESSING' order by created_at, id limit 1;
  perform pg_temp.expect(public.complete_vantage_credit_email(v_a.id, gen_random_uuid(), 'x')::text, 'false', 'a wrong lease token cannot complete');
  perform pg_temp.expect(public.complete_vantage_credit_email(v_a.id, v_a.lease_token, 'provider-id')::text, 'true', 'the lease holder completes');
  perform pg_temp.expect(public.complete_vantage_credit_email(v_a.id, v_a.lease_token, 'provider-id')::text, 'false', 'completing twice is a no-op');
  perform pg_temp.expect((select status from public.vantage_credit_email_outbox where id = v_a.id), 'SENT', 'sent intent is SENT');

  select id, lease_token into v_b from public.vantage_credit_email_outbox where status = 'PROCESSING' order by created_at, id limit 1;
  perform pg_temp.expect(public.fail_vantage_credit_email(v_b.id, v_b.lease_token, 'provider HTTP 500', 60)::text, 'true', 'failure is recorded');
  perform pg_temp.expect((select status from public.vantage_credit_email_outbox where id = v_b.id), 'QUEUED', 'first failure goes back to the queue');
  perform pg_temp.expect((select (available_at > now())::text from public.vantage_credit_email_outbox where id = v_b.id), 'true', 'retry waits for its backoff');

  select id, lease_token into v_c from public.vantage_credit_email_outbox where status = 'PROCESSING' order by created_at desc, id limit 1;
  update public.vantage_credit_email_outbox set attempt_count = 5 where id = v_c.id;
  perform public.fail_vantage_credit_email(v_c.id, v_c.lease_token, 'provider HTTP 500', 60);
  perform pg_temp.expect((select status from public.vantage_credit_email_outbox where id = v_c.id), 'FAILED', 'five attempts end in FAILED');

  -- The mail pipeline never touches the requests or any money table.
  perform pg_temp.expect((select status from public.vantage_credit_requests where id = r1), 'APPROVED', 'request state is untouched by the outbox');
  perform pg_temp.expect((select status from public.vantage_credit_requests where id = r2), 'CANCELLED', 'cancelled state is untouched by the outbox');

  -- Browser roles cannot read or drive the queue; only service_role runs the three worker RPCs.
  if has_table_privilege('authenticated', 'public.vantage_credit_email_outbox', 'SELECT') or has_table_privilege('anon', 'public.vantage_credit_email_outbox', 'SELECT')
     or has_table_privilege('service_role', 'public.vantage_credit_email_outbox', 'SELECT') or has_table_privilege('service_role', 'public.vantage_credit_email_outbox', 'INSERT') then
    raise exception 'outbox table is readable or writable by an API role';
  end if;
  if has_function_privilege('authenticated', 'public.claim_vantage_credit_emails(integer,integer)', 'EXECUTE')
     or has_function_privilege('anon', 'public.claim_vantage_credit_emails(integer,integer)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.complete_vantage_credit_email(uuid,uuid,text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.fail_vantage_credit_email(uuid,uuid,text,integer)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.vantage_credit_enqueue_email()', 'EXECUTE')
     or has_function_privilege('service_role', 'public.vantage_credit_enqueue_email()', 'EXECUTE') then
    raise exception 'worker RPCs or the enqueue trigger are executable by client roles';
  end if;
  if not (has_function_privilege('service_role', 'public.claim_vantage_credit_emails(integer,integer)', 'EXECUTE')
          and has_function_privilege('service_role', 'public.complete_vantage_credit_email(uuid,uuid,text)', 'EXECUTE')
          and has_function_privilege('service_role', 'public.fail_vantage_credit_email(uuid,uuid,text,integer)', 'EXECUTE')) then
    raise exception 'service_role cannot run the worker RPCs';
  end if;
end $$;

rollback;
select 'Vantage credit email outbox PostgreSQL contract: PASS' as result;
