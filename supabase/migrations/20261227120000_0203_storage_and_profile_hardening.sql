-- KYC evidence: same size limit the application enforces, documents and photos only.
-- HEIC/HEIF are included because iPhone photos arrive in those formats.
update storage.buckets
set file_size_limit = 8388608,
    allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf']
where id = 'kyc-documents';

-- Profiles are changed only by server-side functions. No RLS policy allows a
-- direct UPDATE today; removing the grant keeps a future policy from exposing
-- `role` or `kyc_status`.
revoke update on public.profiles from anon, authenticated;
