import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const [sql, route, form, queue] = await Promise.all([
  read('supabase/migrations/20261218160000_0164_unique_verified_identity.sql'),
  read('src/app/api/admin/kyc/[id]/approve/route.ts'),
  read('src/app/dashboard/kyc/page.tsx'),
  read('src/components/admin/KycReviewQueue.tsx'),
]);
for (const token of [
  'extensions.hmac', 'vault.decrypted_secrets', 'fingerprint text primary key',
  'IDENTITY_ALREADY_BOUND', 'PERSON_REVIEW_REQUIRED', 'LEGACY_IDENTITY_REVIEW_REQUIRED',
  'VERIFIED_IDENTITY_BINDING_REQUIRED', 'IDENTITY_CONSENT_REQUIRED',
  'for update', 'on conflict (fingerprint) do nothing',
  'from public, anon, authenticated', 'passport_bio', 'profile_verified_identity_binding',
]) assert.ok(sql.includes(token), 'Missing SQL invariant: ' + token);
assert.match(route, /canAccessIdentityReview\(investmentRole\)/);
assert.match(route, /approve_kyc_unique_identity_server/);
assert.match(form, /record_identity_consent/);
assert.match(form, /passport_bio/);
assert.match(queue, /holderChecked/);
console.log('Unique identity static invariants: PASS');
