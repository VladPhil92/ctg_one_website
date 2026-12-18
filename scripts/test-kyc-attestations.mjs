import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read = p => readFile(new URL('../' + p, import.meta.url), 'utf8');
const [sql, route, form] = await Promise.all([
  read('supabase/migrations/20261218210000_0168_kyc_review_attestations.sql'),
  read('src/app/api/admin/kyc/[id]/approve/route.ts'),
  read('src/components/admin/KycReviewQueue.tsx'),
]);
for (const token of ['private.assert_identity_reviewer(p_actor)', 'v_user=p_actor',
  'KYC_REVIEW_ATTESTATION_REQUIRED', 'before insert or update',
  'revoke execute on function public.approve_kyc_unique_identity_server',
  'enable row level security', 'to service_role']) assert.ok(sql.includes(token), token);
assert.match(route, /approve_kyc_attested_server/);
assert.match(route, /authenticityMethod: z.enum/);
assert.match(route, /holderMethod: z.enum/);
assert.ok(form.includes('issuer_registry'));
assert.ok(form.includes('holderMethod'));
console.log('KYC review attestation invariants passed');
