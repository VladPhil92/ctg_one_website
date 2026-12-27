-- Contract for migration 0203 (isolated local database only).
do $$
begin
  if not exists (
    select 1 from storage.buckets
    where id = 'kyc-documents' and not public and file_size_limit = 8388608
      and allowed_mime_types @> array['image/jpeg','image/heic','application/pdf']
      and not allowed_mime_types @> array['text/html']
  ) then raise exception 'kyc-documents bucket limits missing'; end if;

  if has_table_privilege('authenticated', 'public.profiles', 'UPDATE')
     or has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE')
     or has_column_privilege('authenticated', 'public.profiles', 'kyc_status', 'UPDATE')
     or has_column_privilege('anon', 'public.profiles', 'role', 'UPDATE')
  then raise exception 'browser roles can still update profiles'; end if;
end $$;
