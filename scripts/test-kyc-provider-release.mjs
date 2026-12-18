import assert from 'node:assert/strict';
import { bridgeSettings, bridgeConfigDigest, signRelease, evaluateRelease } from '../src/lib/kyc/provider-release.mjs';

const now = 1780000000;
const env = {
  KYC_BRIDGE_ENABLED: 'true', KYC_BRIDGE_URL: 'https://bridge.example.test/start',
  KYC_BRIDGE_ALLOWED_ORIGIN: 'https://capture.example.test',
  KYC_BRIDGE_PRIVACY_URL: 'https://capture.example.test/privacy',
  KYC_BRIDGE_NAME: 'Synthetic provider', KYC_BRIDGE_SECRET: 'bridge-secret-'.repeat(4),
  KYC_BRIDGE_RELEASE_SECRET: 'release-secret-'.repeat(4),
};
const config = bridgeSettings(env);
assert.ok(config);
assert.equal(evaluateRelease({}, now).state, 'disabled');
assert.equal(evaluateRelease({ ...env, KYC_BRIDGE_URL: 'http://unsafe.test' }, now).state, 'incomplete');
assert.equal(evaluateRelease({ ...env, KYC_BRIDGE_ALLOWED_ORIGIN: 'https://capture.example.test/path' }, now).state, 'incomplete');
assert.equal(evaluateRelease({ ...env, KYC_BRIDGE_RELEASE_SECRET: env.KYC_BRIDGE_SECRET }, now).state, 'incomplete');
assert.equal(evaluateRelease(env, now).state, 'approval_required');
const digest = 'a'.repeat(64);
const token = signRelease(config, env.KYC_BRIDGE_RELEASE_SECRET, digest, now, now + 60);
const approved = { ...env, KYC_BRIDGE_RELEASE_TOKEN: token };
assert.equal(evaluateRelease(approved, now).state, 'ready');
assert.equal(evaluateRelease(approved, now + 60).state, 'expired');
assert.equal(evaluateRelease(approved, now - 1).state, 'invalid_approval');
assert.equal(evaluateRelease({ ...approved, KYC_BRIDGE_NAME: 'Other' }, now).state, 'invalid_approval');
assert.equal(evaluateRelease({ ...approved, KYC_BRIDGE_SECRET: 'other-secret-'.repeat(4) }, now).state, 'invalid_approval');
assert.equal(evaluateRelease({ ...approved, KYC_BRIDGE_RELEASE_TOKEN: token.slice(0, -1) + (token.endsWith('0') ? '1' : '0') }, now).state, 'invalid_approval');
assert.throws(() => signRelease(config, env.KYC_BRIDGE_RELEASE_SECRET, digest, now, now + 31 * 86400));
assert.throws(() => signRelease(config, env.KYC_BRIDGE_SECRET, digest, now, now + 60));
assert.notEqual(bridgeConfigDigest(config), bridgeConfigDigest({ ...config, origin: 'https://other.test' }));
console.log('KYC provider release gate: PASS');

