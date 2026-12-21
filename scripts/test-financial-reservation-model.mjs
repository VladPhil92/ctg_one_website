import assert from 'node:assert/strict';
import { createFixture, project, apply } from './lib/financial-reservation-model.mjs';

const owner = 'owner-a';
const c = (kind, eventId, holdId, now, extra = {}) => ({ owner, kind, eventId, holdId, now, ...extra });
const reserve = (id, rail, amount, now = 1) => c('reserve', 'reserve-' + id, id, now,
  { rail, amountCents: amount, expiry: 10 });
const amounts = (f, available, held, settled) => {
  const p = project(f);
  assert.deepEqual([p.available, p.held, p.settled], [available, held, settled]);
};
const initial = createFixture(owner, 10000n);
const card = reserve('card-a', 'card', 6000n);
let { fixture: f } = apply(initial, card);
amounts(initial, 10000n, 0n, 0n); // immutable
amounts(f, 4000n, 6000n, 0n);
for (const rail of ['cop_transfer', 'mutuo']) {
  assert.throws(() => apply(f, reserve(rail, rail, 6000n)), /INSUFFICIENT_AVAILABLE/);
}
assert.equal(apply(f, card).fixture, f);
assert.equal(apply(f, card).replay, true);
assert.throws(() => apply(f, { ...card, amountCents: 5000n }), /IDEMPOTENCY_CONFLICT/);
assert.throws(() => apply(f, { ...card, owner: 'owner-b' }), /OWNER_MISMATCH/);
assert.throws(() => apply(f, c('expire', 'early', 'card-a', 9)), /EXPIRY_NOT_ALLOWED/);
assert.throws(() => apply(f, c('capture', 'no-submit', 'card-a', 2, { evidence: 'provider:event0' })), /CAPTURE_NOT_ALLOWED/);
f = apply(f, c('submit', 'submit-a', 'card-a', 2)).fixture;
assert.throws(() => apply(f, c('expire', 'late', 'card-a', 11)), /EXPIRY_NOT_ALLOWED/);
assert.throws(() => apply(f, c('cancel', 'no-proof', 'card-a', 11)), /CANCELLATION_EVIDENCE_REQUIRED/);
assert.throws(() => apply(f, c('capture', 'stale', 'card-a', 1, { evidence: 'provider:event0' })), /STALE_EVENT/);
const capture = c('capture', 'capture-a', 'card-a', 12, { evidence: 'provider:event1' });
f = apply(f, capture).fixture;
amounts(f, 4000n, 0n, 6000n);
assert.equal(apply(f, capture).replay, true);
assert.throws(() => apply(f, c('cancel', 'terminal', 'card-a', 13)), /HOLD_NOT_OPEN/);
f = apply(f, reserve('mutuo-a', 'mutuo', 4000n, 3)).fixture;
assert.throws(() => apply(f, reserve('transfer-a', 'cop_transfer', 1n)), /INSUFFICIENT_AVAILABLE/);
f = apply(f, c('expire', 'expiry-m', 'mutuo-a', 10)).fixture;
amounts(f, 4000n, 0n, 6000n);
f = apply(f, reserve('transfer-b', 'cop_transfer', 4000n, 4)).fixture;
f = apply(f, c('submit', 'submit-b', 'transfer-b', 5)).fixture;
assert.throws(() => apply(f, c('capture', 'duplicate-evidence', 'transfer-b', 6, { evidence: 'provider:event1' })), /EXTERNAL_EVENT_REUSED/);
f = apply(f, c('cancel', 'cancel-b', 'transfer-b', 11, { evidence: 'provider:cancel1' })).fixture;
amounts(f, 4000n, 0n, 6000n);
assert.throws(() => apply(f, reserve('bad', 'card', 0n)), /INVALID_RESERVATION/);
assert.throws(() => apply(f, reserve('bad', 'card', 1.5)), /INVALID_RESERVATION/);
assert.throws(() => apply(f, reserve('bad', 'crypto', 1n)), /INVALID_RESERVATION/);
assert.throws(() => apply(f, reserve('bad', 'card', 1n, 10)), /INVALID_RESERVATION/);
const released = apply(apply(initial, reserve('release', 'card', 10000n)).fixture,
  c('cancel', 'release-ok', 'release', 2)).fixture;
amounts(released, 10000n, 0n, 0n);
console.log('CTG reservation lifecycle specification (test-only): PASS');
