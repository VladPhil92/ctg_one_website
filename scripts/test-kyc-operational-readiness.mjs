import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const sql = await read('supabase/migrations/20261218210001_0169_kyc_operational_readiness.sql');
for (const token of ['private.assert_identity_reviewer', 'from public,anon,authenticated',
  'to service_role', 'kyc_documents_storage_select', "(select auth.jwt()->>'aal')='aal2'", 'unbound_verified', 'missing_document_binding', 'key_available']) assert.ok(sql.includes(token), token);
for (const action of ['approve','reject']) {
  const route = await read('src/app/api/admin/kyc/[id]/' + action + '/route.ts');
  assert.match(route, /sameOrigin\(request\)/);
  assert.match(route, /identityRecoveryReviewer\(\)/);
}
assert.match(await read('src/lib/auth/identity-recovery.ts'), /currentLevel !== 'aal2'/);
assert.match(await read('src/app/api/admin/kyc/readiness/route.ts'), /identityRecoveryReviewer\(\)/);
console.log('KYC operational readiness: PASS');
