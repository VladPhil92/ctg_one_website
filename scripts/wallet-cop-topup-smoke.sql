\set ON_ERROR_STOP on

begin;

insert into auth.users (
  instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values
(
  '00000000-0000-0000-0000-000000000000',
  '22000000-0000-0000-0000-000000000001',
  'authenticated','authenticated','wallet-topup-user@example.invalid','',now(),
  '{}'::jsonb,'{}'::jsonb,now(),now()
),
(
  '00000000-0000-0000-0000-000000000000',
  '22000000-0000-0000-0000-000000000002',
  'authenticated','authenticated','wallet-topup-verifier@example.invalid','',now(),
  '{}'::jsonb,'{}'::jsonb,now(),now()
),
(
  '00000000-0000-0000-0000-000000000000',
  '22000000-0000-0000-0000-000000000003',
  'authenticated','authenticated','wallet-topup-reconciler@example.invalid','',now(),
  '{}'::jsonb,'{}'::jsonb,now(),now()
);

-- Synthetic identity binding for this isolated, rolled-back smoke fixture.
insert into private.verified_identity_people(fingerprint,user_id)
values (repeat('1',64),'22000000-0000-0000-0000-000000000001');
-- Seed a historical binding predating review attestations in this rolled-back fixture.
alter table private.verified_identity_documents disable trigger verified_document_review_attestation;
insert into private.verified_identity_documents
  (fingerprint,user_id,submission_id,document_kind,issuing_country,verified_by)
values (repeat('2',64),'22000000-0000-0000-0000-000000000001',
  '22000000-0000-0000-0000-000000000004','CO_CC','CO','22000000-0000-0000-0000-000000000002');
alter table private.verified_identity_documents enable trigger verified_document_review_attestation;

update public.profiles
set kyc_status = 'verified'
where id = '22000000-0000-0000-0000-000000000001';

update public.profiles
set role = 'admin'
where id in (
  '22000000-0000-0000-0000-000000000002',
  '22000000-0000-0000-0000-000000000003'
);


insert into public.investment_participant_profiles(user_id,investment_role)
values ('22000000-0000-0000-0000-000000000002','FINANCE_ADMIN')
on conflict(user_id) do update set investment_role='FINANCE_ADMIN';

-- Exercise the identity binding boundary with synthetic documents in the
-- isolated database. All fixtures are rolled back at the end of this script.
do $identity$
declare
  u1 uuid := '22000000-0000-0000-0000-000000000005';
  u2 uuid := '22000000-0000-0000-0000-000000000006';
  reviewer uuid := '22000000-0000-0000-0000-000000000002';
  sub1 uuid; sub2 uuid; u uuid; sub uuid; typ text; path text;
begin
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,
    raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
  values
    ('00000000-0000-0000-0000-000000000000',u1,'authenticated','authenticated','identity-one@example.invalid','',now(),'{}','{}',now(),now()),
    ('00000000-0000-0000-0000-000000000000',u2,'authenticated','authenticated','identity-two@example.invalid','',now(),'{}','{}',now(),now());
  foreach u in array array[u1,u2] loop
    perform set_config('request.jwt.claim.sub',u::text,true);
    perform set_config('request.jwt.claim.role','authenticated',true);
    perform public.record_identity_consent();
    sub := public.begin_kyc_submission();
    if u=u1 then sub1:=sub; else sub2:=sub; end if;
    typ := 'passport_bio';
    path := u::text || '/' || sub::text || '/' || typ;
    insert into storage.objects(bucket_id,name) values ('kyc-documents',path);
    perform public.register_kyc_document(sub,typ,path);
    perform public.finalize_kyc_submission(sub);
  end loop;
  begin
    perform public.approve_kyc_unique_identity_server(reviewer,sub1,'PASSPORT','CO','TEST12345',
      true,true,'PERSONA PRUEBA UNO',date '1990-01-01',null);
    raise exception 'unattested identity was accepted';
  exception when others then
    if sqlerrm <> 'KYC_REVIEW_ATTESTATION_REQUIRED' then raise; end if;
  end;
  begin
    perform public.approve_kyc_attested_server(reviewer,sub1,'PASSPORT','CO','TEST12345',
      'PERSONA PRUEBA UNO',date '1990-01-01','unknown','in_person',null);
    raise exception 'invalid review method was accepted';
  exception when others then
    if sqlerrm <> 'INVALID_REVIEW_METHOD' then raise; end if;
  end;
  perform public.approve_kyc_attested_server(reviewer,sub1,'PASSPORT','CO','TEST12345',
      'PERSONA PRUEBA UNO',date '1990-01-01','supervised_document_check','in_person',null);
  begin
    perform public.approve_kyc_attested_server(reviewer,sub2,'PASSPORT','CO','TEST12345',
      'PERSONA PRUEBA DOS',date '1991-01-01','supervised_document_check','in_person',null);
    raise exception 'duplicate document was accepted';
  exception when others then
    if sqlerrm <> 'IDENTITY_ALREADY_BOUND' then raise; end if;
  end;
  begin
    perform public.approve_kyc_attested_server(reviewer,sub2,'PASSPORT','CO','OTHER12345',
      'PERSONA PRUEBA UNO',date '1990-01-01','supervised_document_check','in_person',null);
    raise exception 'duplicate person was accepted';
  exception when others then
    if sqlerrm <> 'PERSON_REVIEW_REQUIRED' then raise; end if;
  end;
  if (select kyc_status from public.profiles where id=u2) <> 'pending' then
    raise exception 'duplicate identity changed verification status';
  end if;
end $identity$;

-- Server-only proof submission: claim creation must leave COP untouched.
select set_config('request.jwt.claim.role', 'service_role', true);
select set_config('request.jwt.claim.sub', '22000000-0000-0000-0000-000000000001', true);

select public.submit_wallet_topup_claim_server(
  '22000000-0000-0000-0000-000000000001',
  'bank_transfer',
  100000,
  'BANCO-ABC-1234',
  '22000000-0000-0000-0000-000000000001/wallet-topups/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.pdf',
  repeat('a', 64),
  'receipt.pdf',
  'application/pdf',
  repeat('b', 64)
);

do $$
begin
  if (select balance_cents from public.wallets where user_id = '22000000-0000-0000-0000-000000000001') <> 0 then
    raise exception 'proof submission credited money before reconciliation';
  end if;

  if public._wallet_ledger_balance_cents('22000000-0000-0000-0000-000000000001') <> 0 then
    raise exception 'proof submission posted canonical ledger money before reconciliation';
  end if;

  if not exists (
    select 1
    from public.wallet_topup_claims c
    join public.transactions t on t.id = c.transaction_id
    where c.user_id = '22000000-0000-0000-0000-000000000001'
      and c.state = 'submitted'
      and c.amount_cents = 100000
      and c.normalized_reference = 'BANCOABC1234'
      and t.status = 'pending'
      and t.amount_cents = 100000
  ) then
    raise exception 'server proof submission did not create the expected pending claim';
  end if;
end $$;

-- First control: verifier may validate evidence but still cannot credit COP.
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '22000000-0000-0000-0000-000000000002', true);

select public.verify_wallet_topup_claim(
  (select id from public.wallet_topup_claims where normalized_reference = 'BANCOABC1234'),
  'Bank evidence matched in smoke contract'
);

do $$
begin
  if (select balance_cents from public.wallets where user_id = '22000000-0000-0000-0000-000000000001') <> 0
     or public._wallet_ledger_balance_cents('22000000-0000-0000-0000-000000000001') <> 0 then
    raise exception 'verification credited money before reconciliation';
  end if;
end $$;

-- Segregation of duties: the verifier cannot reconcile their own decision.
do $$
declare
  v_claim uuid := (select id from public.wallet_topup_claims where normalized_reference = 'BANCOABC1234');
begin
  begin
    perform public.reconcile_wallet_topup_claim(v_claim, 'must fail');
    raise exception 'same verifier was allowed to reconcile';
  exception when others then
    if sqlerrm = 'same verifier was allowed to reconcile' then
      raise;
    end if;
    if position('WALLET_TOPUP_INDEPENDENT_RECONCILER_REQUIRED' in sqlerrm) = 0 then
      raise exception 'unexpected same-verifier reconciliation error: %', sqlerrm;
    end if;
  end;
end $$;

-- Second control: a different admin reconciles exactly once.
select set_config('request.jwt.claim.sub', '22000000-0000-0000-0000-000000000003', true);

select public.reconcile_wallet_topup_claim(
  (select id from public.wallet_topup_claims where normalized_reference = 'BANCOABC1234'),
  'Independent finance reconciliation smoke'
);

-- Replay is idempotent and must not double-credit or double-post.
select public.reconcile_wallet_topup_claim(
  (select id from public.wallet_topup_claims where normalized_reference = 'BANCOABC1234'),
  'Replay'
);

do $$
declare
  v_user uuid := '22000000-0000-0000-0000-000000000001';
  v_topup_entries bigint;
begin
  if (select balance_cents from public.wallets where user_id = v_user) <> 100000 then
    raise exception 'independent reconciliation did not credit compatibility cache exactly once';
  end if;

  if public._wallet_ledger_balance_cents(v_user) <> 100000 then
    raise exception 'independent reconciliation did not credit canonical ledger exactly once';
  end if;

  select count(*) into v_topup_entries
  from public.wallet_journal_entries_v2
  where subject_user_id = v_user
    and event_type = 'ledger.topup'
    and metadata ->> 'authoritative' = 'true';
  if v_topup_entries <> 1 then
    raise exception 'reconciled top-up created duplicate canonical journal entries';
  end if;

  if not exists (
    select 1
    from public.wallet_topup_claims c
    join public.transactions t on t.id = c.transaction_id
    where c.normalized_reference = 'BANCOABC1234'
      and c.state = 'reconciled'
      and t.status = 'approved'
  ) then
    raise exception 'reconciled claim/transaction terminal state mismatch';
  end if;

  if not exists (
    select 1 from public.wallet_ledger_activity_v2
    where user_id = v_user
      and event_type = 'ledger.topup'
      and status = 'posted'
      and direction = 'credit'
      and amount_cents = 100000
      and external_reference = 'BANCOABC1234'
  ) then
    raise exception 'wallet ledger did not expose reconciled COP credit';
  end if;

  if not exists (
    select 1 from public.wallet_ledger_reconciliation_v2
    where user_id = v_user
      and ledger_balance_cents = 100000
      and legacy_cache_balance_cents = 100000
      and drift_cents = 0
      and in_sync
      and balance_authority = 'ctg_ledger_v2'
  ) then
    raise exception 'wallet ledger/cache reconciliation failed after COP credit';
  end if;
end $$;

-- Compatibility RPC must not resurrect arbitrary legacy pending deposits.
insert into public.transactions(
  user_id,type,method,amount_cents,status,proof_storage_path,external_reference
) values (
  '22000000-0000-0000-0000-000000000001',
  'deposit','bank_transfer',50000,'pending',
  '22000000-0000-0000-0000-000000000001/wallet-topups/legacy.pdf',
  'LEGACYNOCLAIM999'
);

do $$
declare
  v_tx uuid := (select id from public.transactions where external_reference = 'LEGACYNOCLAIM999');
begin
  begin
    perform public.approve_deposit(v_tx, 'must fail');
    raise exception 'legacy approve_deposit accepted a transaction without a verified claim';
  exception when others then
    if sqlerrm = 'legacy approve_deposit accepted a transaction without a verified claim' then
      raise;
    end if;
    if position('WALLET_TOPUP_CLAIM_REQUIRED' in sqlerrm) = 0 then
      raise exception 'unexpected legacy approval rejection: %', sqlerrm;
    end if;
  end;
end $$;

-- Database privileges are part of the money boundary, not only application code.
do $$
begin
  if has_table_privilege('authenticated', 'public.transactions', 'INSERT') then
    raise exception 'authenticated regained INSERT on public.transactions';
  end if;

  if has_table_privilege('authenticated', 'public.wallet_topup_claims', 'INSERT')
     or has_table_privilege('authenticated', 'public.wallet_topup_claims', 'UPDATE')
     or has_table_privilege('authenticated', 'public.wallet_topup_claims', 'DELETE') then
    raise exception 'authenticated can mutate wallet_topup_claims directly';
  end if;

  if has_function_privilege(
    'authenticated',
    'public.submit_wallet_topup_claim_server(uuid,text,bigint,text,text,text,text,text,text)',
    'EXECUTE'
  ) then
    raise exception 'authenticated can execute server-only top-up submission RPC';
  end if;

  if not has_function_privilege(
    'service_role',
    'public.submit_wallet_topup_claim_server(uuid,text,bigint,text,text,text,text,text,text)',
    'EXECUTE'
  ) then
    raise exception 'service_role cannot execute top-up submission RPC';
  end if;

  if has_function_privilege(
    'authenticated',
    'public.consume_wallet_cop_balance_server(uuid,bigint,text,text,text)',
    'EXECUTE'
  ) then
    raise exception 'authenticated can execute server-only Saldo CTG consumption RPC';
  end if;
end $$;

-- Recovery contract in the isolated database; all fixtures roll back.
do $recovery$
declare
  u uuid := '22000000-0000-0000-0000-000000000001';
  reviewer uuid := '22000000-0000-0000-0000-000000000002';
  rid uuid; repeated uuid; i integer;
begin
  insert into public.investment_participant_profiles(user_id,investment_role)
    values(reviewer,'FINANCE_ADMIN') on conflict(user_id) do update set investment_role='FINANCE_ADMIN';
  select id into rid from public.request_identity_recovery_server(u,'duplicate_identity');
  select id into repeated from public.request_identity_recovery_server(u,'lost_email');
  if rid is distinct from repeated then raise exception 'active recovery duplicated'; end if;
  begin
    perform public.transition_identity_recovery_server(u,rid,'start');
    raise exception 'unauthorized reviewer accepted';
  exception when others then
    if sqlerrm <> 'REVIEWER_FORBIDDEN' then raise; end if;
  end;
  perform public.transition_identity_recovery_server(reviewer,rid,'start');
  perform public.transition_identity_recovery_server(reviewer,rid,'recovery_guidance');
  for i in 2..3 loop
    select id into rid from public.request_identity_recovery_server(u,'other');
    perform public.transition_identity_recovery_server(reviewer,rid,'start');
    perform public.transition_identity_recovery_server(reviewer,rid,'unable_to_verify');
  end loop;
  begin
    perform public.request_identity_recovery_server(u,'other');
    raise exception 'recovery rate limit bypassed';
  exception when others then
    if sqlerrm <> 'RECOVERY_RATE_LIMIT' then raise; end if;
  end;
  if has_function_privilege('authenticated','public.request_identity_recovery_server(uuid,text)','EXECUTE')
    or has_function_privilege('anon','public.list_identity_recovery_server(uuid)','EXECUTE') then
    raise exception 'recovery server RPC exposed to client';
  end if;
end $recovery$;

rollback;
select 'Wallet COP top-up canonical ledger PostgreSQL contract: PASS' as result;

