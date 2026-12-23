import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [queue, page, sql] = await Promise.all([
  read('src/components/admin/WalletTopupReviewQueue.tsx'),
  read('src/app/admin/depositos/page.tsx'),
  read('supabase/migrations/20261219210000_0172_wallet_topup_single_operator_mode.sql'),
]);

// The screen may offer self-reconciliation only when the mode is on AND the viewer is SUPER_ADMIN.
assert.match(page, /investmentProfile\?\.investment_role === 'SUPER_ADMIN' && singleOperator\.data\?\.enabled === true/);
assert.match(page, /canSelfReconcile=\{canSelfReconcile\}/);
assert.match(page, /wallet_topup_single_operator_mode/);
// Default is closed: without the prop the old two-person rule applies.
assert.match(queue, /canSelfReconcile = false/);
assert.match(queue, /claim\.verified_by === currentAdminId && !canSelfReconcile/);
assert.match(queue, /selfReconcile && !canSelfReconcile/);
assert.match(queue, /auto-conciliada/);
// The database stays the authority: it still rejects a self-reconcile unless the mode is active and the actor is SUPER_ADMIN.
assert.match(sql, /WALLET_TOPUP_INDEPENDENT_RECONCILER_REQUIRED/);
assert.match(sql, /public\.get_investment_role\(\) = 'SUPER_ADMIN'/);
// The browser never reads the mode table directly.
assert.doesNotMatch(queue, /wallet_topup_single_operator_mode/);

console.log('wallet top-up queue single-operator invariants passed');
