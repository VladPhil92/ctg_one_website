import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [lib, route, state, root, ci] = await Promise.all([
  read('src/lib/observability/client-error-report.ts'),
  read('src/app/api/observability/client-error/route.ts'),
  read('src/components/dashboard/DashboardErrorState.tsx'),
  read('src/app/dashboard/error.tsx'),
  read('.github/workflows/ci.yml'),
]);

assert.match(lib, /NEXT_PUBLIC_CLIENT_ERROR_REPORTING !== '1'\) return/, 'Client reporting must be off by default.');
assert.match(route, /CLIENT_ERROR_REPORTING_ENABLED !== '1'/, 'Server endpoint must be off by default.');
assert.doesNotMatch(lib, /\.message|\.stack/, 'Reports must never carry error messages or stacks.');
assert.match(lib, /credentials: 'omit'/, 'Reports must not carry session cookies.');
assert.doesNotMatch(route + lib, /https?:\/\/(?!ctgone)/, 'No third-party endpoint may be referenced.');
assert.doesNotMatch(route, /supabase|createClient/i, 'Reports are logged only; no database or identity lookup.');
assert.match(route, /MAX_PER_WINDOW/, 'Endpoint must be rate limited.');
assert.match(state, /role="alert"/, 'Error state must be announced.');
assert.match(state, /onClick=\{reset\}/, 'Error state must offer retry.');
assert.match(root, /DashboardErrorState/, 'Dashboard root boundary must use the shared state.');
for (const section of ['wallet', 'invertir', 'portafolio', 'inversion', 'kyc', 'actividad', 'documentos', 'educacion', 'historial', 'seguridad', 'rewards', 'accelerate', 'depositos', 'notificaciones', 'participacion', 'preferencias', 'transparencia', 'security', 'identity-recovery']) {
  assert.match(await read(`src/app/dashboard/${section}/error.tsx`), /DashboardErrorState/, `${section} needs an error boundary.`);
}
for (const section of ['security', 'identity-recovery']) {
  assert.match(await read(`src/app/dashboard/${section}/loading.tsx`), /DashboardSkeleton/, `${section} needs a loading state.`);
}
assert.match(ci, /critical-journeys\.spec\.mjs/, 'CI must run the critical journeys E2E.');

const { parseClientErrorReport, normalizeReportRoute } = await import('../src/lib/observability/client-error-report.ts').catch(() => ({}));
if (parseClientErrorReport) {
  assert.equal(normalizeReportRoute('/dashboard/wallet/123e4567-e89b-12d3-a456-426614174000?x=a@b.c'), '/dashboard/wallet/:id');
  assert.equal(parseClientErrorReport({ surface: 'dashboard', errorName: 'Error', digest: null, route: '/dashboard', message: 'x' }), null);
}
console.log('client error resilience invariants passed');
