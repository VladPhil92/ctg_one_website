-- Behaviour proof for migration 0193 (activity center "read" state). Disposable database only; rolled back.
\set ON_ERROR_STOP on
begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  t0 timestamptz := '2026-12-01T10:00:00Z';
  r timestamptz;
  n integer;
begin
  -- Boundary: no browser role may write the table directly or call the private bodies.
  if has_table_privilege('authenticated', 'public.activity_center_read_state', 'INSERT')
     or has_table_privilege('authenticated', 'public.activity_center_read_state', 'UPDATE')
     or has_table_privilege('authenticated', 'public.activity_center_read_state', 'DELETE')
     or has_table_privilege('anon', 'public.activity_center_read_state', 'SELECT')
     or has_function_privilege('anon', 'public.mark_activity_center_seen(timestamptz)', 'EXECUTE')
     or has_function_privilege('anon', 'public.my_activity_center_seen()', 'EXECUTE') then
    raise exception 'activity center read state boundary exposed';
  end if;
  if not (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.activity_center_read_state'::regclass) then
    raise exception 'RLS not enabled and forced';
  end if;

  insert into auth.users(id, email) values (a, a::text || '@example.invalid'), (b, b::text || '@example.invalid');

  -- No session: refused.
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    perform public.mark_activity_center_seen(t0);
    raise exception 'unauthenticated write accepted';
  exception when insufficient_privilege then null; end;

  -- User A marks seen; B sees nothing of A.
  perform set_config('request.jwt.claim.sub', a::text, true);
  if public.my_activity_center_seen() is not null then raise exception 'unexpected initial state'; end if;
  if public.mark_activity_center_seen(t0) <> t0 then raise exception 'first mark failed'; end if;
  perform set_config('request.jwt.claim.sub', b::text, true);
  if public.my_activity_center_seen() is not null then raise exception 'foreign state exposed'; end if;

  -- Monotonic: an older value never moves the watermark back; a newer one advances it.
  perform set_config('request.jwt.claim.sub', a::text, true);
  if public.mark_activity_center_seen(t0 - interval '3 days') <> t0 then raise exception 'watermark moved backwards'; end if;
  if public.mark_activity_center_seen(t0 + interval '1 day') <> t0 + interval '1 day' then raise exception 'watermark did not advance'; end if;

  -- Bounded: a far-future value is clamped to about now.
  r := public.mark_activity_center_seen('2999-01-01T00:00:00Z');
  if r > now() + interval '6 minutes' then raise exception 'future watermark accepted'; end if;

  -- Null input is rejected.
  begin
    perform public.mark_activity_center_seen(null);
    raise exception 'null accepted';
  exception when null_value_not_allowed then null; end;

  -- Exactly one row per user.
  select count(*) into n from public.activity_center_read_state where user_id = a;
  if n <> 1 then raise exception 'expected one row, got %', n; end if;
end $$;
rollback;
