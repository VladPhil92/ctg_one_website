import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(path, 'utf8');
for (const action of ['approve', 'reject']) {
  const route = read('src/app/api/admin/kyc/[id]/' + action + '/route.ts');
  assert.match(route, /identityRecoveryReviewer\(\)/);
  assert.match(route, /sameOrigin\(request\)/);
  assert.match(route, /recoveryBody\(request, 8192\)/);
}
assert.match(read('src/lib/auth/identity-recovery.ts'), /currentLevel !== 'aal2'/);
assert.match(read('src/app/admin/kyc/page.tsx'), /identityRecoveryReviewer\(\)/);
const migration = read('supabase/migrations/20261218193000_0167_kyc_reviewer_mfa_boundary.sql');
assert.equal((migration.match(/as restrictive for select to authenticated/g) ?? []).length, 3);
assert.equal((migration.match(/auth.jwt\(\)->>'aal'/g) ?? []).length, 3);
console.log('KYC reviewer MFA boundary checks passed');

