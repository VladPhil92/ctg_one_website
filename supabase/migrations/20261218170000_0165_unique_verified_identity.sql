-- Private, keyed document fingerprints. The key is generated inside Vault.
-- Never store the document number in this registry or expose it to clients.
select vault.create_secret(
  encode(extensions.gen_random_bytes(32), 'hex'),
  'ctg_kyc_document_hmac_v1',
  'HMAC key for verified CTG One identity documents; retain for fingerprint continuity'
);

create table private.verified_identity_documents (
  fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  submission_id uuid not null unique,
  document_kind text not null check (document_kind in ('CO_CC', 'PASSPORT')),
  issuing_country text not null check (issuing_country ~ '^[A-Z]{2}$'),
  key_version smallint not null default 1 check (key_version = 1),
  verified_by uuid not null,
  verified_at timestamptz not null default now()
);
alter table private.verified_identity_documents enable row level security;
revoke all on private.verified_identity_documents from public, anon, authenticated, service_role;
create index verified_identity_documents_user_idx on private.verified_identity_documents(user_id);

-- A second keyed match catches common cross-document cases. A collision
-- requires manual investigation; it is never evidence of fraud by itself.
create table private.verified_identity_people (
  fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$'),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  verified_at timestamptz not null default now()
);
alter table private.verified_identity_people enable row level security;
revoke all on private.verified_identity_people from public, anon, authenticated, service_role;

create table private.identity_consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  policy_version text not null,
  consented_at timestamptz not null default now(),
  primary key(user_id,policy_version)
);
alter table private.identity_consents enable row level security;
revoke all on private.identity_consents from public,anon,authenticated,service_role;
create function public.record_identity_consent() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  insert into private.identity_consents(user_id,policy_version)
    values(auth.uid(),'identity-v1') on conflict do nothing;
end;
$$;
revoke all on function public.record_identity_consent() from public,anon;
grant execute on function public.record_identity_consent() to authenticated;

create function private.guard_identity_consent() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.intake_state='submitted' and old.intake_state is distinct from new.intake_state
    and not exists (select 1 from private.identity_consents c
      where c.user_id=new.user_id and c.policy_version='identity-v1') then
    raise exception 'IDENTITY_CONSENT_REQUIRED';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_identity_consent() from public,anon,authenticated;
create trigger kyc_identity_consent before update of intake_state on public.kyc_submissions
for each row execute function private.guard_identity_consent();

-- No legacy approval path may mark a new submission verified without a binding.
create function private.guard_verified_identity_binding() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'verified' and (tg_op = 'INSERT' or old.status is distinct from new.status)
     and (not exists (select 1 from private.verified_identity_documents d
                     where d.submission_id = new.id and d.user_id = new.user_id)
          or not exists (select 1 from private.verified_identity_people p where p.user_id = new.user_id)) then
    raise exception 'VERIFIED_IDENTITY_BINDING_REQUIRED';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_verified_identity_binding() from public, anon, authenticated;
create trigger kyc_verified_identity_binding before insert or update of status on public.kyc_submissions
for each row execute function private.guard_verified_identity_binding();

-- Only the trusted server may call this function after an authorized human review.
-- The unique index serializes concurrent attempts for the same document.
create function public.approve_kyc_unique_identity_server(
  p_actor_user_id uuid, p_submission_id uuid, p_kind text, p_country text,
  p_document_number text, p_authenticity_checked boolean, p_holder_checked boolean,
  p_legal_name text, p_birth_date date,
  p_admin_notes text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_status text;
  v_number text;
  v_key text;
  v_fingerprint text;
  v_owner uuid;
  v_person text;
  v_name text;
begin
  if p_actor_user_id is null or not exists (
    select 1 from public.profiles where id = p_actor_user_id and role = 'admin'
  ) then raise exception 'ADMIN_ACTOR_FORBIDDEN'; end if;
  if p_authenticity_checked is distinct from true or p_holder_checked is distinct from true then
    raise exception 'IDENTITY_REVIEW_REQUIRED';
  end if;
  if p_kind not in ('CO_CC', 'PASSPORT') or p_kind is null or p_country is null
     or p_country !~ '^[A-Z]{2}$' or (p_kind = 'CO_CC' and p_country <> 'CO') then
    raise exception 'INVALID_DOCUMENT';
  end if;
  v_number := upper(regexp_replace(coalesce(p_document_number, ''), '[[:space:]]', '', 'g'));
  if p_kind = 'CO_CC' then v_number := regexp_replace(v_number, '[.\-]', '', 'g'); end if;
  if (p_kind = 'CO_CC' and v_number !~ '^[0-9]{4,15}$')
     or (p_kind = 'PASSPORT' and v_number !~ '^[A-Z0-9]{4,20}$') then
    raise exception 'INVALID_DOCUMENT';
  end if;
  v_name := upper(translate(normalize(trim(coalesce(p_legal_name,'')), NFKC),
    'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'));
  v_name := regexp_replace(v_name, '[[:space:]]+', ' ', 'g');
  if length(v_name) < 4 or length(v_name) > 200 or p_birth_date is null
     or p_birth_date < date '1900-01-01' or p_birth_date >= current_date then
    raise exception 'INVALID_PERSON_ATTRIBUTES';
  end if;
  select user_id,status into v_user,v_status from public.kyc_submissions
    where id = p_submission_id and status in ('pending','verified') and intake_state = 'submitted' for update;
  if v_user is null then raise exception 'SUBMISSION_NOT_PENDING'; end if;
  -- Existing verified users must be reviewed first. Their original documents
  -- cannot be fingerprinted safely without a verified transcription.
  if v_status = 'pending' and exists (
    select 1 from public.profiles p where p.kyc_status = 'verified'
      and not exists (select 1 from private.verified_identity_people i where i.user_id=p.id)
  ) then raise exception 'LEGACY_IDENTITY_REVIEW_REQUIRED'; end if;
  if v_status = 'verified' and not exists (
    select 1 from public.profiles where id=v_user and kyc_status='verified'
  ) then raise exception 'IDENTITY_REVIEW_REQUIRED'; end if;
  if p_kind = 'CO_CC' and (select count(*) from public.kyc_documents
      where submission_id = p_submission_id and document_type in ('cedula_front','cedula_back')
        and exists (select 1 from storage.objects o where o.bucket_id='kyc-documents' and o.name=kyc_documents.storage_path)) <> 2 then
    raise exception 'DOCUMENTS_INCOMPLETE';
  end if;
  if p_kind = 'PASSPORT' and not exists (select 1 from public.kyc_documents
      where submission_id = p_submission_id and document_type = 'passport_bio'
        and exists (select 1 from storage.objects o where o.bucket_id='kyc-documents' and o.name=kyc_documents.storage_path)) then
    raise exception 'DOCUMENTS_INCOMPLETE';
  end if;
  select decrypted_secret into v_key from vault.decrypted_secrets
    where name = 'ctg_kyc_document_hmac_v1';
  if v_key is null then raise exception 'IDENTITY_KEY_UNAVAILABLE'; end if;
  v_person := encode(extensions.hmac(
    convert_to('ctg-person-v1|' || v_name || '|' || to_char(p_birth_date,'YYYY-MM-DD'), 'UTF8'),
    convert_to(v_key, 'UTF8'), 'sha256'), 'hex');
  insert into private.verified_identity_people(fingerprint,user_id)
    values(v_person,v_user) on conflict do nothing;
  if not exists (select 1 from private.verified_identity_people where fingerprint=v_person and user_id=v_user) then
    raise exception 'PERSON_REVIEW_REQUIRED';
  end if;
  v_fingerprint := encode(extensions.hmac(
    convert_to('ctg-identity-v1|' || p_kind || '|' || p_country || '|' || v_number, 'UTF8'),
    convert_to(v_key, 'UTF8'), 'sha256'), 'hex');
  insert into private.verified_identity_documents
    (fingerprint,user_id,submission_id,document_kind,issuing_country,verified_by)
    values (v_fingerprint,v_user,p_submission_id,p_kind,p_country,p_actor_user_id)
    on conflict (fingerprint) do nothing;
  select user_id into v_owner from private.verified_identity_documents where fingerprint = v_fingerprint;
  if v_owner is distinct from v_user then raise exception 'IDENTITY_ALREADY_BOUND'; end if;
  -- A prior binding for this user must not be silently moved to another submission.
  if not exists (select 1 from private.verified_identity_documents
      where fingerprint = v_fingerprint and submission_id = p_submission_id) then
    raise exception 'IDENTITY_REVIEW_REQUIRED';
  end if;
  if v_status = 'pending' then
    perform public.approve_kyc_server(p_actor_user_id, p_submission_id, p_admin_notes);
  end if;
end;
$$;
revoke all on function public.approve_kyc_unique_identity_server(uuid,uuid,text,text,text,boolean,boolean,text,date,text)
  from public, anon, authenticated;
grant execute on function public.approve_kyc_unique_identity_server(uuid,uuid,text,text,text,boolean,boolean,text,date,text)
  to service_role;

-- Extend the private upload intake to passport identity pages.
create or replace function public.register_kyc_document(p_submission_id uuid, p_document_type text, p_storage_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid := auth.uid(); v_expected_path text;
begin
  if v_user_id is null then raise exception 'authentication required'; end if;
  if p_document_type not in ('cedula_front','cedula_back','passport_bio') then
    raise exception 'unsupported document type';
  end if;
  if not exists (select 1 from public.kyc_submissions where id=p_submission_id
      and user_id=v_user_id and intake_state='uploading') then raise exception 'kyc intake not available'; end if;
  v_expected_path := v_user_id::text || '/' || p_submission_id::text || '/' || p_document_type;
  if p_storage_path is distinct from v_expected_path then raise exception 'invalid storage path'; end if;
  if not exists (select 1 from storage.objects where bucket_id='kyc-documents' and name=p_storage_path)
    then raise exception 'storage object not found'; end if;
  insert into public.kyc_documents(submission_id,document_type,storage_path)
    values(p_submission_id,p_document_type,p_storage_path)
    on conflict (submission_id,document_type) do update set storage_path=excluded.storage_path;
end;
$$;

create or replace function public.finalize_kyc_submission(p_submission_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid := auth.uid(); v_state text; v_cedula integer; v_passport integer;
begin
  if v_user_id is null then raise exception 'authentication required'; end if;
  select intake_state into v_state from public.kyc_submissions
    where id=p_submission_id and user_id=v_user_id for update;
  if v_state is null then raise exception 'kyc submission not found'; end if;
  if v_state='submitted' then return; end if;
  select count(*) filter (where d.document_type in ('cedula_front','cedula_back')),
         count(*) filter (where d.document_type='passport_bio')
    into v_cedula,v_passport from public.kyc_documents d
    where d.submission_id=p_submission_id and exists
      (select 1 from storage.objects o where o.bucket_id='kyc-documents' and o.name=d.storage_path);
  if not ((v_cedula=2 and v_passport=0) or (v_cedula=0 and v_passport=1)) then
    raise exception 'kyc documents incomplete or mixed';
  end if;
  update public.kyc_submissions set intake_state='submitted',submitted_at=now() where id=p_submission_id;
  update public.profiles set kyc_status='pending' where id=v_user_id;
end;
$$;

-- Server-only list for the existing review console. Legacy approvals remain
-- unchanged until an authorized reviewer binds the previously verified record.
create function public.list_legacy_identity_reviews_server()
returns table (submission_id uuid) language sql security definer set search_path = '' as $$
  select distinct on (s.user_id) s.id
  from public.kyc_submissions s join public.profiles p on p.id=s.user_id
  where p.kyc_status='verified' and s.status='verified' and s.intake_state='submitted'
    and not exists (select 1 from private.verified_identity_people i where i.user_id=p.id)
  order by s.user_id,s.created_at desc,s.id desc
  limit 100;
$$;
revoke all on function public.list_legacy_identity_reviews_server() from public,anon,authenticated;
grant execute on function public.list_legacy_identity_reviews_server() to service_role;

create function private.guard_profile_identity_binding() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kyc_status='verified' and (tg_op='INSERT' or old.kyc_status is distinct from new.kyc_status)
    and not exists (select 1 from private.verified_identity_people i where i.user_id=new.id) then
    raise exception 'VERIFIED_IDENTITY_BINDING_REQUIRED';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_profile_identity_binding() from public,anon,authenticated;
create trigger profile_verified_identity_binding before insert or update of kyc_status on public.profiles
for each row execute function private.guard_profile_identity_binding();

-- A resumed intake may switch document type. Remove obsolete registrations
-- only after Storage has removed the corresponding private objects.
create function public.clear_kyc_alternate_documents(p_submission_id uuid, p_kind text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null or p_kind not in ('CO_CC','PASSPORT') or p_kind is null then
    raise exception 'invalid request';
  end if;
  perform 1 from public.kyc_submissions where id=p_submission_id and user_id=v_user
    and intake_state='uploading' for update;
  if not found then raise exception 'kyc intake not available'; end if;
  if exists (select 1 from public.kyc_documents d join storage.objects o
    on o.bucket_id='kyc-documents' and o.name=d.storage_path
    where d.submission_id=p_submission_id and
      ((p_kind='CO_CC' and d.document_type='passport_bio') or
       (p_kind='PASSPORT' and d.document_type in ('cedula_front','cedula_back')))) then
    raise exception 'alternate storage objects must be removed first';
  end if;
  delete from public.kyc_documents d where d.submission_id=p_submission_id and
    ((p_kind='CO_CC' and d.document_type='passport_bio') or
     (p_kind='PASSPORT' and d.document_type in ('cedula_front','cedula_back')));
end;
$$;
revoke all on function public.clear_kyc_alternate_documents(uuid,text) from public,anon;
grant execute on function public.clear_kyc_alternate_documents(uuid,text) to authenticated;
