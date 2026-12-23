import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const exists = path => access(new URL('../' + path, import.meta.url)).then(() => true, () => false);

// Every primary dashboard area must stream a skeleton instead of a blank screen.
for (const area of ['', 'wallet', 'portafolio', 'historial', 'invertir', 'inversion', 'notificaciones', 'documentos', 'depositos', 'kyc', 'seguridad', 'participacion', 'transparencia', 'rewards', 'accelerate', 'educacion', 'preferencias']) {
  const file = `src/app/dashboard/${area ? area + '/' : ''}loading.tsx`;
  assert.ok(await exists(file), `${file} must exist`);
  assert.match(await read(file), /DashboardSkeleton/, `${file} must use the shared skeleton`);
}

const skeleton = await read('src/components/dashboard/DashboardSkeleton.tsx');
assert.doesNotMatch(skeleton, /^'use client'/m, 'Skeletons must stay server-safe');
assert.match(skeleton, /role="status"/);
assert.match(skeleton, /aria-busy="true"/);
assert.match(skeleton, /motion-safe:animate-pulse/, 'Skeleton motion must respect prefers-reduced-motion');
assert.doesNotMatch(skeleton, /fetch\(|supabase|useEffect/i, 'Skeletons are presentation only');

const dashboard = await read('src/components/dashboard/InvestorDashboard.tsx');
assert.match(dashboard, /const DashboardFinancialActivity = dynamic\(/);
assert.match(dashboard, /const DashboardSecurityOverview = dynamic\(/);
assert.match(dashboard, /<DashboardFinancialActivity /);
assert.match(dashboard, /<DashboardSecurityOverview /);
assert.match(dashboard, /href="#dashboard-main"/, 'Skip link must remain');
for (const match of dashboard.matchAll(/<Link[^>]*key=\{href\}[^>]*>/g)) {
  assert.doesNotMatch(match[0], /prefetch=\{false\}/, 'Primary navigation must prefetch for instant navigation');
}
console.log('Dashboard performance invariants: PASS');
