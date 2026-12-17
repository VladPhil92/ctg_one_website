import type { HealthCheck, SystemHealthSnapshot } from './health';
import { getDeploymentMetadata } from './deployment';
import { probeRuntimeSchemaCompatibility } from './runtime-schema';
import { EXPECTED_DATABASE_MIGRATION, EXPECTED_DATABASE_MIGRATION_COUNT } from './schema-version';

function summarize(checks: HealthCheck[]) {
  return checks.reduce(
    (acc, check) => {
      if (check.status === 'healthy') acc.healthy += 1;
      else if (check.status === 'degraded') acc.degraded += 1;
      else if (check.status === 'unhealthy') acc.unhealthy += 1;
      else acc.pendingSchema += 1;
      return acc;
    },
    { healthy: 0, degraded: 0, unhealthy: 0, pendingSchema: 0 }
  );
}

export async function addInfrastructureHealth(
  snapshot: SystemHealthSnapshot
): Promise<SystemHealthSnapshot> {
  const checks = [...snapshot.checks];
  const deployment = getDeploymentMetadata();

  checks.push({
    id: 'deployment-identity',
    label: 'Render deployment identity',
    status: deployment.provider === 'render' && Boolean(deployment.commit) ? 'healthy' : 'degraded',
    detail: deployment.commit
      ? `Provider=${deployment.provider}; commit=${deployment.commit}; branch=${deployment.branch ?? 'unknown'}; repository=${deployment.repository ?? 'unknown'}; service=${deployment.service ?? 'unknown'}.`
      : 'Runtime does not expose an authoritative Render commit SHA.',
  });

  // The legacy get_system_migration_health RPC is service_role-only since 0144 and
  // compared a remote timestamp version with the logical version, so it could never
  // report alignment. Use the canonical server-side probe that the production build
  // gate and /api/health already rely on.
  const started = Date.now();
  const schema = await probeRuntimeSchemaCompatibility();
  const latencyMs = Date.now() - started;
  const observed = schema.observedMigrationCount;

  checks.push({
    id: 'schema-drift',
    label: 'Git ↔ Supabase migration alignment',
    status: !schema.probeAvailable
      ? 'degraded'
      : !schema.compatible
        ? 'unhealthy'
        : schema.exact
          ? 'healthy'
          : 'degraded',
    detail: !schema.probeAvailable
      ? `Could not verify authoritative migration history: ${schema.errorCode ?? 'unknown error'}.`
      : !schema.compatible
        ? `Migration drift detected: repository/runtime expects ${EXPECTED_DATABASE_MIGRATION} (${EXPECTED_DATABASE_MIGRATION_COUNT} migrations) and Supabase reports ${observed ?? 'unknown'} migrations${schema.requiredMigrationPresent ? '' : ' without the required migration'}.`
        : schema.exact
          ? `Repository/runtime expects ${EXPECTED_DATABASE_MIGRATION} and Supabase reports the same semantic migration (${observed} migrations). No migration drift detected.`
          : `Database is ahead of this release (${observed} vs ${EXPECTED_DATABASE_MIGRATION_COUNT} migrations) and contains the required migration ${EXPECTED_DATABASE_MIGRATION}: compatible DB-first rollout.`,
    latencyMs,
  });

  const summary = summarize(checks);
  const status: SystemHealthSnapshot['status'] = summary.unhealthy > 0
    ? 'unhealthy'
    : summary.degraded > 0 || summary.pendingSchema > 0
      ? 'degraded'
      : 'healthy';

  return {
    ...snapshot,
    status,
    checks,
    summary,
    checkedAt: new Date().toISOString(),
  };
}
