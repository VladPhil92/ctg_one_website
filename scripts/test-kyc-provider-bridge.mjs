import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { signProviderMessage, verifyProviderMessage } from '../src/lib/kyc/provider-signature.mjs';
const secret = 'test-secret-with-at-least-32-bytes';
const now = 1780000000000;
const ts = String(now / 1000);
const body = Buffer.from('{"session_id":"test"}');
const sig = signProviderMessage(secret, ts, body);
assert.equal(verifyProviderMessage(secret, ts, sig, body, now), true);
assert.equal(verifyProviderMessage(secret, ts, sig, Buffer.from('altered'), now), false);
assert.equal(verifyProviderMessage(secret, ts, sig, body, now + 301000), false);
assert.equal(verifyProviderMessage(secret, ts, 'bad', body, now), false);
assert.equal(verifyProviderMessage(secret, null, null, body, now), false);
const sql = await readFile(new URL('../supabase/migrations/20261218220000_0170_kyc_provider_bridge.sql', import.meta.url), 'utf8');
for (const token of ['enable row level security','private.assert_identity_reviewer','SESSION_CLOSED','INVALID_RESULT','from public, anon, authenticated','to service_role']) assert.ok(sql.includes(token), token);
assert.ok(!sql.includes("kyc_status="));
console.log('KYC provider bridge: PASS');

