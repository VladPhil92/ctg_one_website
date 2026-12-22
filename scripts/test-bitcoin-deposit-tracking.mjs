// Behavioral tests for the provider-neutral Bitcoin deposit tracker (sandbox only). Node >= 22 strips TS types.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BitcoinDepositTracker, creditIdempotencyKey } from '../src/lib/wallet/bitcoin-deposits/tracker.ts';
import { SimulatedBitcoinCustody, InMemoryReceiveAccounts, InMemoryLedgerCredit, InMemoryDepositStore } from '../src/lib/wallet/bitcoin-deposits/simulator.ts';
import { isBitcoinDepositTrackingEnabled, readBitcoinDepositPolicy } from '../src/lib/wallet/bitcoin-deposits/config.ts';

const ADDR = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
const tx = (c) => c.repeat(64);
const obs = (o = {}) => ({ txid: tx('a'), vout: 0, address: ADDR, amountSats: 50_000n, confirmations: 0, blockHash: null, ...o });
function setup({ enabled = true, minConfirmations = 6 } = {}) {
  const custody = new SimulatedBitcoinCustody();
  const ledger = new InMemoryLedgerCredit();
  const store = new InMemoryDepositStore();
  const t = new BitcoinDepositTracker(custody, new InMemoryReceiveAccounts([{ address: ADDR, ownerId: 'owner-1' }]), ledger, store,
    { enabled, minConfirmations, minAmountSats: 10_000n });
  return { custody, ledger, store, t };
}

// Gate and policy are fail closed.
assert.equal(isBitcoinDepositTrackingEnabled({}), false);
assert.equal(isBitcoinDepositTrackingEnabled({ BITCOIN_DEPOSIT_TRACKING_ENABLED: 'TRUE' }), false);
assert.equal(isBitcoinDepositTrackingEnabled({ BITCOIN_DEPOSIT_TRACKING_ENABLED: 'true' }), true);
assert.equal(readBitcoinDepositPolicy({ BITCOIN_DEPOSIT_MIN_CONFIRMATIONS: '1' }).minConfirmations, 6, 'cannot weaken below floor');
assert.equal(readBitcoinDepositPolicy({ BITCOIN_DEPOSIT_MIN_CONFIRMATIONS: '2.5' }).minConfirmations, 6);
assert.equal(readBitcoinDepositPolicy({ BITCOIN_DEPOSIT_MIN_CONFIRMATIONS: '12' }).minConfirmations, 12);

// Disabled: no custody call, no state.
{
  const { custody, store, t } = setup({ enabled: false });
  custody.set(obs({ confirmations: 10, blockHash: 'b1' }));
  const s = await t.poll();
  assert.equal(s.enabled, false); assert.equal(custody.listCalls, 0); assert.equal(store.rows.size, 0);
}

// Happy path: pending -> still pending -> credited exactly once; polls are idempotent.
{
  const { custody, ledger, store, t } = setup();
  custody.set(obs());
  await t.poll();
  assert.equal(store.rows.get(`${tx('a')}:0`).state, 'pending');
  custody.set(obs({ confirmations: 5, blockHash: 'b1' }));
  await t.poll();
  assert.equal(store.rows.get(`${tx('a')}:0`).state, 'pending');
  assert.equal(ledger.postings.size, 0);
  custody.set(obs({ confirmations: 6, blockHash: 'b1' }));
  const s = await t.poll();
  assert.equal(s.credited, 1);
  for (let i = 0; i < 3; i++) await t.poll();
  assert.equal(ledger.balances.get('owner-1'), 50_000n);
  assert.equal(ledger.postings.size, 1);
  assert.ok(ledger.postings.has(creditIdempotencyKey(`${tx('a')}:0`)));
  assert.equal(store.rows.get(`${tx('a')}:0`).state, 'credited');
}

// Reorg before credit: block hash changes, then disappears, then returns. Never credited early.
{
  const { custody, ledger, store, t } = setup();
  custody.set(obs({ confirmations: 4, blockHash: 'b1' })); await t.poll();
  custody.set(obs({ confirmations: 1, blockHash: 'b2' })); await t.poll();
  assert.equal(store.rows.get(`${tx('a')}:0`).state, 'pending');
  custody.remove(tx('a'), 0);
  const s = await t.poll();
  assert.equal(s.dropped, 1); assert.equal(store.rows.get(`${tx('a')}:0`).state, 'dropped');
  custody.set(obs({ confirmations: 7, blockHash: 'b3' })); await t.poll();
  assert.equal(store.rows.get(`${tx('a')}:0`).state, 'credited');
  assert.equal(ledger.postings.size, 1);
}

// Reorg after credit: never reversed automatically; goes to review and stays frozen.
{
  const { custody, ledger, store, t } = setup();
  custody.set(obs({ confirmations: 6, blockHash: 'b1' })); await t.poll();
  custody.set(obs({ confirmations: 2, blockHash: 'b9' }));
  const s = await t.poll();
  assert.equal(s.needsReview, 1);
  assert.equal(store.rows.get(`${tx('a')}:0`).reviewReason, 'reorg_after_credit');
  custody.set(obs({ confirmations: 30, blockHash: 'b9' })); await t.poll();
  assert.equal(store.rows.get(`${tx('a')}:0`).state, 'needs_review');
  assert.equal(ledger.balances.get('owner-1'), 50_000n, 'no automatic reversal or second credit');
}
{
  const { custody, store, t } = setup();
  custody.set(obs({ confirmations: 6, blockHash: 'b1' })); await t.poll();
  custody.remove(tx('a'), 0); await t.poll();
  assert.equal(store.rows.get(`${tx('a')}:0`).reviewReason, 'vanished_after_credit');
}

// Anomalies are never credited.
for (const [name, o, reason] of [
  ['dust', obs({ amountSats: 500n, confirmations: 9, blockHash: 'b' }), 'below_minimum_amount'],
  ['impossible', obs({ amountSats: 2_100_000_000_000_001n, confirmations: 9, blockHash: 'b' }), 'impossible_amount'],
  ['bad txid', obs({ txid: 'zz', confirmations: 9, blockHash: 'b' }), 'malformed_output'],
  ['confirmed w/o block', obs({ confirmations: 9, blockHash: null }), 'confirmed_without_block'],
]) {
  const { custody, ledger, store, t } = setup();
  custody.set(o); await t.poll();
  assert.equal(ledger.postings.size, 0, name);
  assert.equal([...store.rows.values()][0].reviewReason, reason, name);
}
{ // amount changes under the same output
  const { custody, ledger, store, t } = setup();
  custody.set(obs({ confirmations: 2, blockHash: 'b' })); await t.poll();
  custody.set(obs({ amountSats: 99_000n, confirmations: 9, blockHash: 'b' })); await t.poll();
  assert.equal(store.rows.get(`${tx('a')}:0`).reviewReason, 'output_changed');
  assert.equal(ledger.postings.size, 0);
}

// Unknown addresses are ignored and counted.
{
  const { custody, ledger, store, t } = setup();
  custody.set(obs({ address: 'bc1qother', confirmations: 9, blockHash: 'b' }));
  const s = await t.poll();
  assert.equal(store.rows.size, 0); assert.equal(ledger.postings.size, 0); assert.equal(s.seen, 0);
}

// Ledger failure leaves the record retryable; retry credits once.
{
  const { custody, ledger, store, t } = setup();
  custody.set(obs({ confirmations: 8, blockHash: 'b' }));
  ledger.failNext = true;
  await assert.rejects(t.poll(), /ledger_unavailable/);
  assert.equal(store.rows.get(`${tx('a')}:0`).state, 'confirmed');
  await t.poll(); await t.poll();
  assert.equal(ledger.postings.size, 1);
  assert.equal(store.rows.get(`${tx('a')}:0`).state, 'credited');
}

// Concurrent polls credit once.
{
  const { custody, ledger, t } = setup();
  custody.set(obs({ confirmations: 8, blockHash: 'b' }));
  await Promise.allSettled([t.poll(), t.poll(), t.poll()]);
  await t.poll();
  assert.equal(ledger.postings.size, 1);
  assert.equal(ledger.balances.get('owner-1'), 50_000n);
}

// Structural invariants: no floats for money, no provider SDKs, no key material, default off.
const dir = '../src/lib/wallet/bitcoin-deposits/';
for (const f of ['types.ts', 'config.ts', 'tracker.ts', 'simulator.ts']) {
  const src = readFileSync(new URL(dir + f, import.meta.url), 'utf8');
  assert.ok(!/parseFloat|Number\(.*[Ss]ats|toFixed|Math\.round/.test(src), `${f}: no float money math`);
  assert.ok(!/privateKey|seed|mnemonic|xprv|fetch\(/i.test(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), `${f}: no keys or network`);
}
console.log('bitcoin deposit tracking: ok');
