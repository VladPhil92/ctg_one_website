\set ON_ERROR_STOP on
-- Administrative fixtures act with a completed second factor (migration 0197).
select set_config('request.jwt.claims', '{"aal":"aal2"}', false);

-- Exercise operational/admin snapshots under a real SUPER_ADMIN identity.
-- Sensitive Operations snapshots are backend-only after migration 0144; their
-- grants are certified separately by the SECURITY DEFINER exposure contracts.
-- This ephemeral clean-database smoke therefore evaluates those read models as
-- the CI database owner, while the ordinary admin command snapshot is exercised
-- through its intended authenticated application role.
BEGIN;

INSERT INTO auth.users(id, email, aud, role, raw_user_meta_data)
VALUES (
  '00000000-0000-0000-0000-000000000057'::uuid,
  'operations-intelligence-smoke@ctgone.local',
  'authenticated',
  'authenticated',
  '{}'::jsonb
);

UPDATE public.profiles
SET role = 'admin'
WHERE id = '00000000-0000-0000-0000-000000000057'::uuid;

-- The clean installation has no bound owner; provision only the rolled-back
-- test identity as the CI database owner, without weakening the production guard.
INSERT INTO private.ctg_superadmin_owner(singleton, user_id)
VALUES (true, '00000000-0000-0000-0000-000000000057'::uuid);

INSERT INTO public.investment_participant_profiles(user_id, investment_role)
VALUES ('00000000-0000-0000-0000-000000000057'::uuid, 'SUPER_ADMIN');

-- Verify that even a privileged write cannot assign the exclusive role to a
-- different account or accidentally demote the bound owner.
INSERT INTO auth.users(id, email, aud, role, raw_user_meta_data)
VALUES ('00000000-0000-0000-0000-000000000058'::uuid,
        'owner-guard-smoke@ctgone.local', 'authenticated', 'authenticated', '{}'::jsonb);

DO $owner_test$
BEGIN
  BEGIN
    INSERT INTO public.investment_participant_profiles(user_id, investment_role)
    VALUES ('00000000-0000-0000-0000-000000000058'::uuid, 'SUPER_ADMIN')
    ON CONFLICT (user_id) DO UPDATE SET investment_role = EXCLUDED.investment_role;
    RAISE EXCEPTION 'unexpected promotion of a non-owner';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'CTG_SUPERADMIN_OWNER_ONLY' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE public.investment_participant_profiles SET investment_role = 'PARTICIPANT'
    WHERE user_id = '00000000-0000-0000-0000-000000000057'::uuid;
    RAISE EXCEPTION 'unexpected demotion of the owner';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'CTG_SUPERADMIN_OWNER_IMMUTABLE' THEN RAISE; END IF;
  END;
END $owner_test$;

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000057', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);

-- Backend-only aggregate read models. The clean-db harness owns this rolled-back
-- fixture, so it can inspect the function results without changing production
-- grants or restoring browser execution.
DO $$
DECLARE
  v_snapshot jsonb;
  v_operations jsonb;
BEGIN
  v_snapshot := public.get_operations_intelligence_snapshot();

  IF (v_snapshot ->> 'mode') IS DISTINCT FROM 'READ_ONLY' THEN
    RAISE EXCEPTION 'operations intelligence snapshot must declare READ_ONLY mode';
  END IF;

  IF coalesce((v_snapshot #>> '{ai_contract,read_only}')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'operations intelligence AI contract must remain read-only';
  END IF;

  IF coalesce((v_snapshot #>> '{ai_contract,mutations_allowed}')::boolean, true) IS NOT FALSE THEN
    RAISE EXCEPTION 'operations intelligence AI contract must prohibit mutations';
  END IF;

  IF NOT (v_snapshot ? 'business' AND v_snapshot ? 'integrity' AND v_snapshot ? 'async_work') THEN
    RAISE EXCEPTION 'operations intelligence snapshot missing required aggregate sections';
  END IF;

  IF v_snapshot::text ~* '(participant_user_id|provider_event_key|external_reference|merchant_reference|destination_account|bank_account|payment_reference|payment_proof_path)' THEN
    RAISE EXCEPTION 'operations intelligence snapshot exposed a prohibited identifier/reference field';
  END IF;

  v_operations := public.get_operations_dashboard_snapshot(12);
  IF NOT (v_operations ? 'business' AND v_operations ? 'lot_performance') THEN
    RAISE EXCEPTION 'operations dashboard snapshot missing business/lot performance sections';
  END IF;

  IF jsonb_typeof(v_operations -> 'lot_performance') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'operations dashboard lot performance must be a bounded array';
  END IF;

  IF jsonb_array_length(v_operations -> 'lot_performance') > 12 THEN
    RAISE EXCEPTION 'operations dashboard exceeded requested lot bound';
  END IF;
END $$;

-- System Health server boundary (0162): service_role only; the actor is
-- revalidated as SUPER_ADMIN inside PostgreSQL before any delegation happens.
DO $$
BEGIN
  IF has_function_privilege('anon', 'public.get_system_migration_health_server(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.get_system_migration_health_server(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'System Health server boundary must not be executable by browser-facing roles';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.get_system_migration_health_server(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'System Health server boundary must be executable by service_role';
  END IF;
  BEGIN
    PERFORM public.get_system_migration_health_server('00000000-0000-0000-0000-000000000058'::uuid);
    RAISE EXCEPTION 'a non-SUPER_ADMIN actor must be rejected by the System Health server boundary';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'INVESTMENT_%' THEN RAISE; END IF;
  END;
END $$;

-- Browser-facing aggregate admin command snapshot remains authenticated.
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  v_admin jsonb;
BEGIN
  v_admin := public.get_admin_command_snapshot();
  IF NOT (
    v_admin ? 'total_users'
    AND v_admin ? 'pending_kyc'
    AND v_admin ? 'pending_deposits'
    AND v_admin ? 'operational_wallet_balance_cents'
    AND v_admin ? 'pending_investment_orders'
  ) THEN
    RAISE EXCEPTION 'admin command snapshot missing required aggregate fields';
  END IF;

  IF v_admin::text ~* '(email|full_name|phone|external_reference|payment_proof_storage_path)' THEN
    RAISE EXCEPTION 'admin command snapshot exposed row-level PII/payment evidence';
  END IF;
END $$;

RESET ROLE;
ROLLBACK;
