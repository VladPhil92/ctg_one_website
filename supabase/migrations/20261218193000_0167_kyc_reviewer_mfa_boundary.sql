-- Reviewers must use an AAL2 session to read another person's KYC data.
-- Existing permissive policies still determine who may access each row.
create policy kyc_submissions_require_review_mfa on public.kyc_submissions
  as restrictive for select to authenticated
  using (user_id = (select auth.uid()) or (select auth.jwt()->>'aal') = 'aal2');

create policy kyc_documents_require_review_mfa on public.kyc_documents
  as restrictive for select to authenticated
  using ((select auth.jwt()->>'aal') = 'aal2' or exists (
    select 1 from public.kyc_submissions s
    where s.id = kyc_documents.submission_id and s.user_id = (select auth.uid())
  ));

create policy kyc_storage_require_review_mfa on storage.objects
  as restrictive for select to authenticated
  using (bucket_id <> 'kyc-documents' or
    split_part(name, '/', 1) = (select auth.uid())::text or
    (select auth.jwt()->>'aal') = 'aal2');
