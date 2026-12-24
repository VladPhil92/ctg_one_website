// Every administrative surface requires a second factor (AAL2).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { adminMfaSurface, sessionHasMfa } from '../src/lib/auth/admin-mfa.ts';

const walk = dir => readdirSync(dir).flatMap(name => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : [path];
});

// Classification of the real route tree: a new admin route is covered by default.
const adminRoutes = walk('src/app/api').filter(file => /\/admin\/.*route\.ts$/.test(file));
assert.ok(adminRoutes.length > 30, 'admin route discovery looks broken');
for (const file of adminRoutes) {
  const pathname = file.replace(/^src\/app/, '').replace(/\/route\.ts$/, '');
  if (pathname.startsWith('/api/nvetcareapp/')) continue; // separate Nvet Care identity (ADR-002)
  const expected = pathname === '/api/investment/admin/financial-control' ? null : 'api';
  assert.equal(adminMfaSurface(pathname), expected, `${pathname} must require MFA`);
}

for (const page of ['/admin', '/admin/roles', '/admin/finance/crypto-address-pool', '/inversion/admin/orders', '/dashboard/educacion/operaciones/ciclo']) {
  assert.equal(adminMfaSurface(page), 'page', page);
}
for (const open of ['/admin/security/mfa', '/dashboard', '/dashboard/seguridad/mfa', '/administracion', '/api/dashboard/portfolio']) {
  assert.equal(adminMfaSurface(open), null, open);
}

const client = (result) => ({ auth: { mfa: { getAuthenticatorAssuranceLevel: async () => result } } });
assert.equal(await sessionHasMfa(client({ data: { currentLevel: 'aal2' }, error: null })), true);
assert.equal(await sessionHasMfa(client({ data: { currentLevel: 'aal1' }, error: null })), false);
assert.equal(await sessionHasMfa(client({ data: null, error: new Error('x') })), false);

const middleware = readFileSync('src/lib/supabase/middleware.ts', 'utf8');
assert.match(middleware, /adminMfaSurface\(pathname\)/, 'the proxy must enforce the MFA policy');

// Role guards that hand out the service-role client repeat the check next to the role test.
const guards = [...walk('src/app/api/admin'), ...walk('src/lib')]
  .filter(file => /\.ts$/.test(file))
  .filter(file => /function (requireSuperAdmin|requireApprover)\b/.test(readFileSync(file, 'utf8')));
assert.ok(guards.length >= 9, 'admin guard discovery looks broken');
for (const file of guards) assert.match(readFileSync(file, 'utf8'), /sessionHasMfa\(supabase\)/, `${file} guard must require MFA`);

console.log('admin MFA surface invariants passed');
