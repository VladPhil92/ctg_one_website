-- Store only the review method and internal identifiers, never document contents.
create table private.kyc_review_attestations (
  submission_id uuid primary key references public.kyc_submissions(id) on delete cascade,
  reviewer_id uuid references auth.users(id) on delete set null,
  authenticity_method text not null check (authenticity_method in ('issuer_registry','supervised_document_check')),
  holder_method text not null check (holder_method in ('in_person','supervised_remote')),
  recorded_at timestamptz not null default now()
);
alter table private.kyc_review_attestations enable row level security;
revoke all on private.kyc_review_attestations from public,anon,authenticated,service_role;

create function private.require_kyc_review_attestation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.kyc_review_attestations a
    where a.submission_id=new.submission_id and a.reviewer_id=new.verified_by) then
    raise exception 'KYC_REVIEW_ATTESTATION_REQUIRED';
  end if;
  return new;
end;
$$;
revoke all on function private.require_kyc_review_attestation() from public,anon,authenticated,service_role;
create trigger verified_document_review_attestation before insert or update on private.verified_identity_documents
for each row execute function private.require_kyc_review_attestation();

create function public.approve_kyc_attested_server(
  p_actor uuid,p_submission uuid,p_kind text,p_country text,p_document_number text,
  p_legal_name text,p_birth_date date,p_authenticity_method text,p_holder_method text,p_notes text
) returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  perform private.assert_identity_reviewer(p_actor);
  if not exists(select 1 from auth.users u where u.id=p_actor and u.email_confirmed_at is not null) then
    raise exception 'REVIEWER_FORBIDDEN';
  end if;
  select s.user_id into v_user from public.kyc_submissions s where s.id=p_submission for update;
  if v_user is null or v_user=p_actor then raise exception 'REVIEWER_FORBIDDEN'; end if;
  if p_authenticity_method is null or p_authenticity_method not in ('issuer_registry','supervised_document_check')
    or p_holder_method is null or p_holder_method not in ('in_person','supervised_remote') then
    raise exception 'INVALID_REVIEW_METHOD';
  end if;
  insert into private.kyc_review_attestations(submission_id,reviewer_id,authenticity_method,holder_method)
    values(p_submission,p_actor,p_authenticity_method,p_holder_method);
  perform public.approve_kyc_unique_identity_server(p_actor,p_submission,p_kind,p_country,
    p_document_number,true,true,p_legal_name,p_birth_date,p_notes);
end;
$$;
revoke all on function public.approve_kyc_attested_server(uuid,uuid,text,text,text,text,date,text,text,text)
  from public,anon,authenticated;
grant execute on function public.approve_kyc_attested_server(uuid,uuid,text,text,text,text,date,text,text,text) to service_role;
revoke execute on function public.approve_kyc_unique_identity_server(uuid,uuid,text,text,text,boolean,boolean,text,date,text) from service_role;
