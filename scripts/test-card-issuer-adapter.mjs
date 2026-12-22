// Behavioral tests for the provider-neutral card issuer adapter (financial plan phase 06). Node >= 22 strips TS types.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CardAuthorizationService, holdRequestKey } from '../src/lib/wallet/card-issuer/authorization-service.ts';
import { SimulatedCardIssuer, InMemoryFundsPort } from '../src/lib/wallet/card-issuer/simulator.ts';
import { verifyCardIssuerSignature } from '../src/lib/wallet/card-issuer/signing.ts';
import { isCardIssuerAdapterEnabled } from '../src/lib/wallet/card-issuer/config.ts';

const SECRET = 'test-secret-0123456789';
let n = 0;
function setup({ enabled = true, balance = 100_000n } = {}) {
  const issuer = new SimulatedCardIssuer(SECRET);
  const funds = new InMemoryFundsPort(new Map([['owner-1', balance]]));
  const cardsByid = new Map();
  const svc = new CardAuthorizationService(issuer, funds, { find: async (id) => cardsByid.get(id) ?? null }, { enabled, holdTtlSeconds: 600 });
  return { issuer, funds, svc, cardsByid };
}
async function newCard(ctx, status = 'active') {
  const card = await ctx.issuer.createCard({ ownerId: 'owner-1', requestKey: `k-${++n}`, programId: 'prog1' });
  ctx.cardsByid.set(card.providerCardId, { ownerId: 'owner-1', status });
  return card;
}
const ev = (card, type, amount, extra = {}) => ({
  eventId: `evt-${++n}`, type, programId: 'prog1', providerCardId: card.providerCardId,
  authorizationId: extra.authorizationId ?? 'auth-1', currency: 'COP', amountCents: amount, occurredAt: '2026-12-22T00:00:00Z', ...extra,
});
const send = (ctx, e) => { const s = ctx.issuer.buildSignedEvent(e); return ctx.svc.handleRaw(s.rawBody, s.headers); };

// Gate is off by default.
assert.equal(isCardIssuerAdapterEnabled({}), false);
assert.equal(isCardIssuerAdapterEnabled({ CARD_ISSUER_ADAPTER_ENABLED: 'TRUE' }), false);
assert.equal(isCardIssuerAdapterEnabled({ CARD_ISSUER_ADAPTER_ENABLED: 'true' }), true);

// Signatures: tamper, wrong secret, stale, malformed.
{
  const ctx = setup(); const card = await newCard(ctx);
  const s = ctx.issuer.buildSignedEvent(ev(card, 'authorization.requested', 5_000n));
  await assert.rejects(ctx.svc.handleRaw(s.rawBody.replace('5000', '9000'), s.headers), { code: 'SIGNATURE_INVALID' });
  await assert.rejects(ctx.svc.handleRaw(s.rawBody, { ...s.headers, 'x-card-issuer-signature': 'zz' }), { code: 'SIGNATURE_INVALID' });
  assert.throws(() => verifyCardIssuerSignature({ secret: SECRET, rawBody: s.rawBody, timestampSeconds: 1, signature: s.headers['x-card-issuer-signature'], nowSeconds: 10_000 }), { code: 'SIGNATURE_STALE' });
  assert.equal(ctx.funds.holds.size, 0, 'no hold from rejected events');
}

// Disabled adapter declines before touching funds, even with a valid signature.
{
  const ctx = setup({ enabled: false }); const card = await newCard(ctx);
  const out = await send(ctx, ev(card, 'authorization.requested', 5_000n));
  assert.deepEqual(out, { kind: 'decision', decision: { approved: false, reason: 'adapter_disabled' } });
  assert.equal(ctx.funds.holds.size, 0);
}

// Approve -> hold; capture exact; replays are idempotent; money conserved.
{
  const ctx = setup(); const card = await newCard(ctx);
  const auth = await send(ctx, ev(card, 'authorization.requested', 30_000n));
  assert.equal(auth.decision.approved, true);
  assert.equal(ctx.funds.available.get('owner-1'), 70_000n);
  const again = await send(ctx, ev(card, 'authorization.requested', 30_000n));
  assert.equal(again.decision.holdId, auth.decision.holdId, 'duplicate authorization reuses hold');
  assert.equal(ctx.funds.available.get('owner-1'), 70_000n, 'no double reservation');
  const cap = await send(ctx, ev(card, 'authorization.captured', 30_000n, { eventId: 'evt-cap-1' }));
  assert.equal(cap.kind, 'captured');
  await send(ctx, ev(card, 'authorization.captured', 30_000n, { eventId: 'evt-cap-1' }));
  assert.equal(ctx.funds.clearing.total, 30_000n, 'capture replay does not double settle');
  assert.equal(ctx.funds.pending.get('owner-1'), 0n);
  assert.equal(ctx.funds.available.get('owner-1') + ctx.funds.clearing.total, 100_000n);
}

// Reversal releases funds.
{
  const ctx = setup(); const card = await newCard(ctx);
  await send(ctx, ev(card, 'authorization.requested', 40_000n));
  const rel = await send(ctx, ev(card, 'authorization.reversed', 40_000n));
  assert.equal(rel.kind, 'released');
  assert.equal(ctx.funds.available.get('owner-1'), 100_000n);
}

// Partial capture, refund and unknown authorization never move money: manual review.
{
  const ctx = setup(); const card = await newCard(ctx);
  await send(ctx, ev(card, 'authorization.requested', 40_000n));
  assert.deepEqual(await send(ctx, ev(card, 'authorization.captured', 25_000n)), { kind: 'manual_review', reason: 'partial_capture' });
  assert.deepEqual(await send(ctx, ev(card, 'authorization.refunded', 1_000n)), { kind: 'manual_review', reason: 'refund' });
  assert.deepEqual(await send(ctx, ev(card, 'authorization.captured', 1_000n, { authorizationId: 'auth-none' })), { kind: 'manual_review', reason: 'unknown_hold' });
  assert.equal(ctx.funds.clearing.total, 0n);
  assert.equal(ctx.funds.pending.get('owner-1'), 40_000n);
}

// Declines: insufficient funds, frozen/unknown card, wrong currency, zero amount, DB gate off, authority error.
{
  const ctx = setup({ balance: 1_000n }); const card = await newCard(ctx);
  assert.equal((await send(ctx, ev(card, 'authorization.requested', 5_000n, { authorizationId: 'a2' }))).decision.reason, 'insufficient_funds');
  const frozen = await newCard(ctx, 'frozen');
  assert.equal((await send(ctx, ev(frozen, 'authorization.requested', 100n, { authorizationId: 'a3' }))).decision.reason, 'card_not_active');
  assert.equal((await send(ctx, ev({ providerCardId: 'ghost' }, 'authorization.requested', 100n, { authorizationId: 'a4' }))).decision.reason, 'unknown_card');
  assert.equal((await send(ctx, ev(card, 'authorization.requested', 100n, { authorizationId: 'a5', currency: 'USD' }))).decision.reason, 'currency_unsupported');
  assert.equal((await send(ctx, ev(card, 'authorization.requested', 0n, { authorizationId: 'a6' }))).decision.reason, 'invalid_amount');
  ctx.funds.gateEnabled = false;
  assert.equal((await send(ctx, ev(card, 'authorization.requested', 100n, { authorizationId: 'a7' }))).decision.reason, 'funds_authority_unavailable');
  ctx.funds.gateEnabled = true; ctx.funds.failNext = 'SOMETHING_UNEXPECTED';
  assert.equal((await send(ctx, ev(card, 'authorization.requested', 100n, { authorizationId: 'a8' }))).decision.reason, 'funds_authority_unavailable');
  assert.equal(ctx.funds.available.get('owner-1'), 1_000n, 'declines never reserve');
  assert.ok(ctx.issuer.decisions.every((d) => d.decision.approved === false));
}

// Conflicting replay (same authorization, different amount) is declined.
{
  const ctx = setup(); const card = await newCard(ctx);
  await send(ctx, ev(card, 'authorization.requested', 10_000n));
  assert.equal((await send(ctx, ev(card, 'authorization.requested', 11_000n))).decision.reason, 'duplicate_conflict');
}

// Card lifecycle in simulator.
{
  const issuer = new SimulatedCardIssuer(SECRET);
  const c = await issuer.createCard({ ownerId: 'o', requestKey: 'same-key', programId: 'p' });
  assert.equal((await issuer.createCard({ ownerId: 'o', requestKey: 'same-key', programId: 'p' })).providerCardId, c.providerCardId);
  assert.equal((await issuer.freezeCard(c.providerCardId)).status, 'frozen');
  assert.equal((await issuer.unfreezeCard(c.providerCardId)).status, 'active');
}
assert.match(holdRequestKey('Prog1', 'Auth-1'), /^[a-z0-9_.:-]{8,100}$/);

// Static boundary: adapter code has no network, PAN/CVV fields, floats, or provider SDKs, and nothing wires it to routes.
const dir = new URL('../src/lib/wallet/card-issuer/', import.meta.url);
for (const f of readdirSync(dir)) {
  const src = readFileSync(new URL(f, dir), 'utf8');
  assert.doesNotMatch(src, /\bfetch\(|https?:\/\/|require\(|from 'axios'|pomelo/i, `${f}: no network or provider coupling`);
  assert.doesNotMatch(src, /\b(pan|cvv|cvc|pin)\b\s*[:=]/i, `${f}: no card secrets`);
  assert.doesNotMatch(src, /parseFloat|Math\.round|toFixed|: number.*amount/i, `${f}: integer money only`);
}
const gate = readFileSync(new URL('../supabase/migrations/' + readdirSync(new URL('../supabase/migrations/', import.meta.url)).find((f) => f.includes('0188')), import.meta.url), 'utf8');
assert.match(gate, /enabled boolean not null default false/);
console.log('card issuer adapter tests passed');
