import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');
const guide = await read('../src/components/dashboard/KycUnlockGuide.tsx');
const page = await read('../src/app/dashboard/kyc/page.tsx');

// Guide is shown only while the user can still submit.
assert.match(page, /\{showForm && <KycUnlockGuide \/>\}/);

// Each advertised capability is truly gated on verified identity in server code.
const deposits = await read('../src/app/api/wallet/deposits/route.ts');
assert.match(deposits, /kyc_status !== 'verified'/);
const pisao = await read('../src/app/api/dashboard/pisao-loans/route.ts');
assert.match(pisao, /kyc_status !== 'verified'/);
const checkout = await read('../supabase/migrations/0008_investment_orders_checkout.sql');
assert.match(checkout, /v_kyc/);
assert.match(guide, /Saldo CTG/);
assert.match(guide, /PISÁO/);
assert.match(guide, /Craft Beer/);

// No review-time or approval promise: that is an operating commitment, not a code fact.
const copy = guide.replace(/\/\/.*$/gm, '');
assert.doesNotMatch(copy, /\b\d+\s*(horas|hora|días|dia|minutos|h\b)/i);
assert.doesNotMatch(copy, /garantiz|inmediat|aprobad[oa] (autom|al instante)/i);
// Upload limit in the copy matches the form's real limit.
assert.match(copy, /8 MB/);
assert.match(page, /8 MB/);
console.log('KYC unlock guide contracts passed.');
