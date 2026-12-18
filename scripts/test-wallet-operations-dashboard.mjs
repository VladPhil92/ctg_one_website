import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { summarizeWalletOperations as summarize, walletOperationsThresholds as thresholds } from '../src/lib/wallet/operations-dashboard-policy.mjs';

const zero = { criticalOpen: 0, reconciliationOpen: 0, authorizedStuck: 0, recentFailed: 0 };
const config = { workerSecretPresent: true, polygonRpcConfigured: true };
assert.equal(summarize(zero, config), 'healthy');
for (const key of ['reconciliationOpen', 'authorizedStuck', 'recentFailed']) {
  assert.equal(summarize({ ...zero, [key]: 1 }, config), 'warning');
}
assert.equal(summarize(zero, { ...config, workerSecretPresent: false }), 'warning');
assert.equal(summarize(zero, { ...config, polygonRpcConfigured: false }), 'warning');
assert.equal(summarize({ ...zero, criticalOpen: 1, recentFailed: 1 }, config), 'critical');
for (const bad of [null, -1, NaN, 0.5, undefined]) {
  assert.throws(() => summarize({ ...zero, criticalOpen: bad }, config));
}
assert.deepEqual(thresholds({}), { authorizedStuckAfterSeconds: 600, failedLookbackSeconds: 86400 });
assert.deepEqual(thresholds({ WALLET_OPERATIONS_AUTHORIZED_STUCK_AFTER_SECONDS: '300', WALLET_OPERATIONS_FAILED_LOOKBACK_SECONDS: '999999' }), { authorizedStuckAfterSeconds: 300, failedLookbackSeconds: 86400 });
const route = readFileSync('src/app/api/admin/wallet/operations-health/route.ts', 'utf8');
const service = readFileSync('src/lib/wallet/operations-dashboard.ts', 'utf8');
assert.match(route, /identityRecoveryReviewer\(\)/);
assert.match(route, /403/);
assert.match(route, /503/);
assert.doesNotMatch(service, /\.(insert|update|delete|upsert|rpc)\(/);
assert.match(service, /count: 'exact', head: true/);
console.log('Wallet operations dashboard invariants passed');
