import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const [sql, helper, user, admin, approve] = await Promise.all([
  read('supabase/migrations/20261218190000_0166_identity_recovery_risk_controls.sql'),
  read('src/lib/auth/identity-recovery.ts'),
  read('src/app/api/account/identity-recovery/route.ts'),
  read('src/app/api/admin/identity-recovery/route.ts'),
  read('src/app/api/admin/kyc/[id]/approve/route.ts'),
]);
for (const token of ['enable row level security','pg_advisory_xact_lock','RECOVERY_RATE_LIMIT',
  'REVIEWER_FORBIDDEN','INVALID_TRANSITION','to service_role','duplicate_document']) assert.ok(sql.includes(token), token);
assert.match(sql, /from auth\.users u where u\.id=p_user/);
assert.match(helper, /currentLevel !== 'aal2'/);
assert.match(helper, /canAccessIdentityReview/);
for (const route of [user, admin]) assert.match(route, /sameOrigin\(request\)/);
assert.match(user, /p_user: account.user.id/);
assert.match(admin, /identityRecoveryReviewer/);
assert.match(approve, /record_identity_risk_server/);
console.log('Identity recovery security invariants: PASS');
