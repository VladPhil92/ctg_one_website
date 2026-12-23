-- Behaviour proof for migration 0191. Disposable database only, after all migrations. Everything is rolled back.
\set ON_ERROR_STOP on
begin;
do $g$ begin
  if current_setting('ctg.financial_test_target', true) is distinct from 'local-ephemeral-supabase' then
    raise exception 'FINANCIAL_TEST_TARGET_REQUIRED';
  end if;
end $g$;

create function pg_temp.uid(n integer) returns uuid language sql as $$ select ('37000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
-- One request for lender n; returns 'ok' or the error code raised.
create function pg_temp.ask(n integer, amount bigint, k text) returns text language plpgsql as $$
begin
  perform public.create_pisao_loan_server(pg_temp.uid(n), amount, 12, 'vtest', repeat('a', 64), repeat('x', 300),
    '127.0.0.1', k, 'PISAO-' || upper(substr(md5(k), 1, 8)), now());
  return 'ok';
exception when others then return sqlerrm;
end $$;
create function pg_temp.expect(p_got text, p_want text, p_what text) returns void language plpgsql as $$
begin if p_got is distinct from p_want then raise exception 'FAILED %: expected %, got %', p_what, p_want, p_got; end if; end $$;

-- Lender 0 is the super admin; 1..20 are verified lenders with synthetic identity bindings.
insert into auth.users(id, email) select pg_temp.uid(n), 'offer' || n || '@example.test' from generate_series(0, 20) n;
insert into public.profiles(id, email) select pg_temp.uid(n), 'offer' || n || '@example.test' from generate_series(0, 20) n on conflict do nothing;
insert into private.verified_identity_people(fingerprint, user_id)
  select lpad(to_hex(1000 + n), 64, '0'), pg_temp.uid(n) from generate_series(1, 20) n;
update public.profiles set kyc_status = 'verified' where id in (select pg_temp.uid(n) from generate_series(1, 20) n);
update public.profiles set role = 'admin' where id = pg_temp.uid(0);
-- 0161 binds SUPER_ADMIN to one owner; a fresh disposable database has none, so bind the synthetic one (rolled back).
insert into private.ctg_superadmin_owner(singleton, user_id) values (true, pg_temp.uid(0));
insert into public.investment_participant_profiles(user_id, investment_role) values (pg_temp.uid(0), 'SUPER_ADMIN')
  on conflict (user_id) do update set investment_role = 'SUPER_ADMIN';
update public.pisao_loan_settings set enabled = true, approved_contract_version = 'vtest', reason = 'disposable database test';
delete from public.pisao_loan_invitations;

do $$
declare a uuid := pg_temp.uid(0); today date := (now() at time zone 'America/Bogota')::date; n integer;
begin
  perform pg_temp.expect(pg_temp.ask(1, 100000, 'offer-key-0001'), 'PISAO_INVITATION_REQUIRED', 'not invited');
  for n in 1..20 loop perform public.set_pisao_loan_invitation_server(a, pg_temp.uid(n), true, 'disposable database test'); end loop;
  perform pg_temp.expect(pg_temp.ask(1, 100000, 'offer-key-0001'), 'PISAO_RATE_UNCERTIFIED', 'no certification');

  -- A ceiling below the agreed rate in one band blocks only that band.
  perform public.record_pisao_rate_certification_server(a, today, today, 'synthetic', 1000000, 9000, 6000, 4000, 'disposable database test');
  perform pg_temp.expect(pg_temp.ask(1, 30000000, 'offer-key-big'), 'PISAO_RATE_ABOVE_LIMIT', 'large band above limit');
  perform pg_temp.expect(pg_temp.ask(1, 100000000, 'offer-key-max'), 'PISAO_RATE_ABOVE_LIMIT', 'large band max');
  perform pg_temp.expect(pg_temp.ask(1, 100000, 'offer-key-0001'), 'ok', 'small band');
  perform pg_temp.expect(pg_temp.ask(1, 100000, 'offer-key-0001'), 'ok', 'replay');

  -- Revoked invitation blocks new requests, not the replay of an existing one.
  perform public.set_pisao_loan_invitation_server(a, pg_temp.uid(1), false, 'disposable database test');
  perform pg_temp.expect(pg_temp.ask(1, 100000, 'offer-key-0002'), 'PISAO_INVITATION_REQUIRED', 'revoked');
  perform pg_temp.expect(pg_temp.ask(1, 100000, 'offer-key-0001'), 'ok', 'replay after revoke');
  perform public.set_pisao_loan_invitation_server(a, pg_temp.uid(1), true, 'disposable database test');

  -- 18 lenders at most; an existing lender can still add obligations.
  for n in 2..18 loop perform pg_temp.expect(pg_temp.ask(n, 100000, 'offer-key-l' || n), 'ok', 'lender ' || n); end loop;
  perform pg_temp.expect(pg_temp.ask(19, 100000, 'offer-key-l19'), 'PISAO_OFFER_LIMIT', '19th lender');
  -- 45 obligations at most (3 open per lender): 18 so far, 27 more reach the cap.
  for n in 1..13 loop
    perform pg_temp.expect(pg_temp.ask(n, 100000, 'offer-key-b' || n), 'ok', 'second ' || n);
    perform pg_temp.expect(pg_temp.ask(n, 100000, 'offer-key-c' || n), 'ok', 'third ' || n);
  end loop;
  perform pg_temp.expect(pg_temp.ask(14, 100000, 'offer-key-b14'), 'ok', 'obligation 45');
  perform pg_temp.expect(pg_temp.ask(15, 100000, 'offer-key-b15'), 'PISAO_OFFER_LIMIT', 'obligation 46');
  if (select count(*) from public.pisao_loans where user_id between pg_temp.uid(1) and pg_temp.uid(20)) <> 45 then raise exception 'count'; end if;
end $$;

do $$ begin
  begin update public.pisao_rate_certifications set ceiling_up_to_6_bp = 100; raise exception 'mutable';
  exception when others then if sqlerrm <> 'PISAO_RATE_CERTIFICATIONS_APPEND_ONLY' then raise; end if; end;
  if has_function_privilege('authenticated', 'public.set_pisao_loan_invitation_server(uuid,uuid,boolean,text)', 'execute')
     or has_table_privilege('authenticated', 'public.pisao_loan_invitations', 'select') then raise exception 'exposed'; end if;
end $$;
rollback;
select 'PISAO_CLOSED_OFFER_DB_TEST_OK' as result;
