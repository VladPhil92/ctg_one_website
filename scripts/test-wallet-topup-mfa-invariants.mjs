import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [guard, verify, reconcile, reject] = await Promise.all([
  read('src/lib/security/wallet-topup-admin-guard.ts'),
  read('src/app/api/admin/wallet-topups/[id]/verify/route.ts'),
  read('src/app/api/admin/wallet-topups/[id]/reconcile/route.ts'),
  read('src/app/api/admin/wallet-topups/[id]/reject/route.ts'),
]);

// The guard keeps the admin check and adds AAL2 through the shared financial assurance evaluator.
assert.match(guard, /rpc\('is_admin'\)/);
assert.match(guard, /evaluateFinancialAuthAssurance\(context\)/);
assert.match(guard, /!assurance\.allowed/);
assert.match(guard, /status: 403/);
assert.match(guard, /MFA_REQUIRED/);

// The two steps that attest or credit money must go through it, and use the id it returns as the actor.
for (const [name, source] of [['verify', verify], ['reconcile', reconcile]]) {
  assert.match(source, /authorizeWalletTopupMutation\(request\)/, `${name} must require MFA`);
  assert.match(source, /p_actor_user_id: auth\.userId/, `${name} must use the guarded actor`);
  assert.doesNotMatch(source, /createClient\b/, `${name} must not skip the guard with a plain client`);
}
// Rejecting never credits balance, so it does not use the money guard. It still
// requires AAL2 like every admin surface (proxy and migration 0200).
assert.doesNotMatch(reject, /authorizeWalletTopupMutation/);

console.log('wallet top-up MFA invariants passed');
