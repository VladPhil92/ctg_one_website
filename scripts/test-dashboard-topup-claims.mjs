import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/account/topup-claims.ts', import.meta.url), 'utf8');
const js = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { buildTopupClaims, isTopupClaimsView, isPendingTopupState, topupStateCopy, buildTopupPendingSummary, parseTopupPendingSummary } =
  await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

const row = (over = {}) => ({
  id: 'c1', user_id: 'u1', rail: 'bre_b_qr', amount_cents: 5000000, external_reference: 'REF1', state: 'submitted',
  rejection_reason: null, created_at: '2026-12-19T10:00:00Z', verified_at: null, reconciled_at: null, rejected_at: null, ...over,
});

// Only submitted and verified claims are pending; reconciled and rejected never inflate it.
const view = buildTopupClaims([
  row(), row({ id: 'c2', state: 'verified', amount_cents: '250000' }),
  row({ id: 'c3', state: 'reconciled', reconciled_at: '2026-12-19T11:00:00Z' }),
  row({ id: 'c4', state: 'rejected', rejected_at: '2026-12-19T11:00:00Z', rejection_reason: 'Monto no coincide' }),
], 'u1');
assert.equal(view.pendingCents, 5000000 + 250000);
assert.equal(view.claims.find(c => c.id === 'c3').resolvedAt, '2026-12-19T11:00:00Z');
assert.equal(view.claims.find(c => c.id === 'c4').rejectionReason, 'Monto no coincide');
assert.equal(view.claims.find(c => c.id === 'c1').rejectionReason, null);
assert.equal(isPendingTopupState('reconciled'), false);
assert.equal(isPendingTopupState('rejected'), false);

// Fail closed on foreign, malformed or unsafe rows.
assert.equal(buildTopupClaims([row({ user_id: 'other' })], 'u1'), null);
assert.equal(buildTopupClaims([row({ amount_cents: 0 })], 'u1'), null);
assert.equal(buildTopupClaims([row({ amount_cents: -5 })], 'u1'), null);
assert.equal(buildTopupClaims([row({ amount_cents: '1.5' })], 'u1'), null);
assert.equal(buildTopupClaims([row({ amount_cents: Number.MAX_SAFE_INTEGER + 1 })], 'u1'), null);
assert.equal(buildTopupClaims([row({ state: 'approved' })], 'u1'), null);
assert.equal(buildTopupClaims([row({ rail: 'cash' })], 'u1'), null);
assert.equal(buildTopupClaims([row({ created_at: 'nope' })], 'u1'), null);
assert.equal(buildTopupClaims([row({ amount_cents: Number.MAX_SAFE_INTEGER }), row({ id: 'c9', amount_cents: 10 })], 'u1'), null);
assert.deepEqual(buildTopupClaims([], 'u1'), { ownerId: 'u1', claims: [], pendingCents: 0 });

// Client-side guard rejects a response that belongs to another account.
assert.equal(isTopupClaimsView(view, 'u1'), true);
assert.equal(isTopupClaimsView(view, 'u2'), false);
assert.equal(isTopupClaimsView({ ...view, pendingCents: -1 }, 'u1'), false);

// Copy never claims money is available before reconciliation.
for (const state of ['submitted', 'verified']) assert.match(topupStateCopy(state).detail, /Falta|Aún no está/);
assert.match(topupStateCopy('reconciled').detail, /Ya está en tu Saldo CTG/);

// Structural boundary: read-only, own-claims scope, no proof or reviewer data.
const route = await readFile(new URL('../src/app/api/dashboard/topups/route.ts', import.meta.url), 'utf8');
assert.match(route, /\.eq\('user_id', user\.id\)/);
assert.doesNotMatch(route, /export async function (POST|PUT|PATCH|DELETE)/);
assert.doesNotMatch(route, /createAdminClient|service_role/);
const selected = route.match(/\.select\('([^']+)'\)/)[1];
for (const forbidden of ['proof_storage_path', 'proof_sha256', 'verified_by', 'reconciled_by', 'rejected_by', 'verification_notes', 'idempotency_key']) {
  assert.ok(!selected.includes(forbidden), `route must not select ${forbidden}`);
}
const page = await readFile(new URL('../src/app/dashboard/depositos/page.tsx', import.meta.url), 'utf8');
assert.match(page, /<TopupClaimsStatus userId=\{userId\}/);
console.log('Dashboard top-up claims contracts passed.');

const summary = buildTopupPendingSummary([row(), row({ id: 'c2', state: 'verified', amount_cents: '250000' })], 'u1');
assert.deepEqual(summary, { ownerId: 'u1', pendingCents: 5250000, pendingCount: 2, hasMore: false });
assert.deepEqual(parseTopupPendingSummary(summary, 'u1'), summary);
assert.equal(parseTopupPendingSummary(summary, 'other'), null);
for (const invalid of [{ pendingCount: 0 }, { pendingCents: 0 }, { pendingCount: 21 }, { hasMore: true }, { pendingCents: 1 }, { hasMore: 'false' }]) {
  assert.equal(parseTopupPendingSummary({ ...summary, ...invalid }, 'u1'), null);
}
const empty = buildTopupPendingSummary([], 'u1');
assert.deepEqual(parseTopupPendingSummary(empty, 'u1'), { ownerId: 'u1', pendingCents: 0, pendingCount: 0, hasMore: false });
const many = Array.from({ length: 21 }, (_, i) => row({ id: 'id' + i, amount_cents: 100 }));
assert.deepEqual(buildTopupPendingSummary(many, 'u1'), { ownerId: 'u1', pendingCents: 2000, pendingCount: 20, hasMore: true });
assert.equal(buildTopupPendingSummary([...many, row()], 'u1'), null);
assert.equal(buildTopupPendingSummary([...many.slice(0, 20), row({ user_id: 'other' })], 'u1'), null);
for (const invalid of [row({ state: 'reconciled' }), row({ user_id: 'other' }), row({ amount_cents: '0' }), row({ id: '' })]) {
  assert.equal(buildTopupPendingSummary([invalid], 'u1'), null);
}
assert.equal(buildTopupPendingSummary([row(), row()], 'u1'), null);
assert.equal(buildTopupPendingSummary([row({ amount_cents: Number.MAX_SAFE_INTEGER }), row({ id: 'c2', amount_cents: 1 })], 'u1'), null);
assert.match(route, /\.select\('id,user_id,state,amount_cents'\)/);
assert.match(route, /\.in\('state', \['submitted', 'verified'\]\)/);
assert.match(route, /\.limit\(PENDING_SUMMARY_LIMIT \+ 1\)/);
console.log('Dashboard pending top-up summary contracts passed.');
