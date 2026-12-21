import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseFinancialIntegration, FINANCIAL_INTEGRATION_VERSION } from '../src/lib/wallet/financial-integration.ts';
const owner = 'authenticated-owner';
const value = { version: FINANCIAL_INTEGRATION_VERSION, ownerId: owner, mode: 'read_only',
  privateFinancing: { state: 'ready', investedCents: 600000000, outstandingCents: 500000000,
    principalReturnedCents: 100000000, interestPaidCents: 18000000, interestRemainingCents: 20000000 },
  cards: { state: 'waitlist', joined: true },
  operations: { cardIssuance: false, cardPayments: false, copTransfers: false, walletFundedMutuo: false, mutuoWalletPayouts: false },
};
const clone = () => structuredClone(value);
assert.deepEqual(parseFinancialIntegration(value, owner), value);
assert.equal('availableBalanceCents' in parseFinancialIntegration(value, owner), false);
assert.equal(parseFinancialIntegration(value, 'other-owner'), null);
assert.equal(parseFinancialIntegration(undefined, owner), null);
assert.equal(parseFinancialIntegration({ ...value, version: 'future' }, owner), null);
const zero = clone();
for (const name of Object.keys(zero.privateFinancing).filter(k => k !== 'state')) zero.privateFinancing[name] = 0;
assert.deepEqual(parseFinancialIntegration(zero, owner), zero);
const unavailable = { ...clone(), privateFinancing: { state: 'unavailable' }, cards: { state: 'unavailable' } };
assert.deepEqual(parseFinancialIntegration(unavailable, owner), unavailable);
for (const name of Object.keys(value.operations)) {
  const altered = clone(); altered.operations[name] = true;
  assert.equal(parseFinancialIntegration(altered, owner), null, name + ' must stay disabled');
}
for (const bad of [-1, 1.2, Number.MAX_SAFE_INTEGER + 1, '1', null]) {
  const altered = clone(); altered.privateFinancing.interestPaidCents = bad;
  assert.equal(parseFinancialIntegration(altered, owner), null);
}
const mismatch = clone(); mismatch.privateFinancing.outstandingCents++;
assert.equal(parseFinancialIntegration(mismatch, owner), null);
assert.equal(parseFinancialIntegration({ ...value, cards: { state: 'waitlist', joined: 'true' } }, owner), null);
assert.equal(parseFinancialIntegration({ ...value, privateFinancing: { state: 'unavailable', outstandingCents: 100 } }, owner), null);
assert.equal(parseFinancialIntegration({ ...value, operations: { ...value.operations, unapprovedRail: true } }, owner), null);
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const route = read('src/app/api/wallet/overview/route.ts');
const contract = read('src/lib/wallet/domain.ts');
const ui = read('src/app/dashboard/wallet/page.tsx');
assert.ok(route.includes('readPisaoPortfolio(userId)') && route.includes("eq('user_id', userId).maybeSingle()"));
assert.ok(route.includes('portfolio?.ownerId === userId') && route.includes('...overview,\n      financialIntegration'));
assert.ok(!/\.insert\(|\.update\(|\.delete\(|\.rpc\(/.test(route), 'read route cannot move money');
assert.ok(contract.includes('parseFinancialIntegration(financialIntegration, owner)'));
assert.ok(ui.includes('overview.balance.availableBalanceCents') && ui.includes('financing.outstandingCents'));
assert.ok(ui.includes('Solo un abono conciliado es disponible.'));
console.log('CTG Financial Integration V1 producer + read surface: PASS');

const { buildCopAccountRead, parseCopAccountRead, isDashboardFinancialSnapshot } = await import('../src/lib/account/financial-snapshot.ts');
const expected = { ownerId: owner, asOf: '2026-12-21T20:00:00Z', availableCents: 90000 };
const posted = { id: 'ledger-1', user_id: owner, status: 'posted', currency: 'COP', amount_cents: '10000', direction: 'debit', occurred_at: '2026-12-21T19:00:00Z' };
const account = buildCopAccountRead(expected, [posted]);
assert.ok(account);
assert.equal(account.availableCents, 90000);
assert.deepEqual(account.reserved, { state: 'not_enabled' });
assert.deepEqual(account.recentPosted, [{ id: 'ledger-1', direction: 'debit', amountCents: 10000, occurredAt: posted.occurred_at }]);
assert.deepEqual(parseCopAccountRead(account, expected), account);
assert.deepEqual(buildCopAccountRead({ ...expected, availableCents: 0 }, []).recentPosted, []);
for (const bad of [
  { ...posted, user_id: 'other' }, { ...posted, status: 'pending' }, { ...posted, currency: 'USD' },
  { ...posted, direction: 'neutral' }, { ...posted, amount_cents: '-1' }, { ...posted, amount_cents: '0' },
  { ...posted, amount_cents: '9007199254740992' }, { ...posted, occurred_at: 'invalid' },
]) assert.equal(buildCopAccountRead(expected, [bad]), null);
assert.equal(buildCopAccountRead(expected, [posted, posted]), null);
const seven = Array.from({ length: 7 }, (_, i) => ({ ...posted, id: String(i), amount_cents: i + 1 }));
assert.deepEqual(buildCopAccountRead(expected, seven).recentPosted.map(x => x.id), ['6','5','4','3','2']);
assert.equal(buildCopAccountRead(expected, [...seven, ...seven, ...seven]), null);
assert.equal(parseCopAccountRead({ ...account, reserved: { state: 'not_enabled', amountCents: 0 } }, expected), null);
assert.equal(parseCopAccountRead({ ...account, reserved: { state: 'ready', amountCents: 500 } }, expected), null);
assert.equal(parseCopAccountRead({ ...account, availableCents: 1 }, expected), null);
assert.equal(parseCopAccountRead({ ...account, ownerId: 'other' }, expected), null);
assert.equal(parseCopAccountRead({ ...account, asOf: '2026-12-22T00:00:00Z' }, expected), null);
assert.equal(parseCopAccountRead({ ...account, recentPosted: [account.recentPosted[0], account.recentPosted[0]] }, expected), null);
assert.equal(parseCopAccountRead({ ...account, recentPosted: [...buildCopAccountRead(expected, seven).recentPosted].reverse() }, expected), null);
const snapshot = { version: 'dashboard-financial-v1', ownerId: owner, asOf: expected.asOf,
  wallet: { state: 'ready', data: { currency: 'COP', availableCents: expected.availableCents } },
  investment: { state: 'error' }, activity: { state: 'error' }, copAccount: account };
assert.equal(isDashboardFinancialSnapshot(snapshot), true);
assert.equal(isDashboardFinancialSnapshot({ ...snapshot, copAccount: { ...account, ownerId: 'other' } }), false);
assert.equal(isDashboardFinancialSnapshot({ ...snapshot, wallet: { state: 'error' } }), false);
const dashboardRoute = read('src/app/api/dashboard/financial/route.ts');
for (const source of [route, dashboardRoute]) {
  assert.ok(source.includes("buildCopAccountRead(") && source.includes(".eq('status', 'posted').eq('currency', 'COP')"));
  assert.ok(source.includes(".order('id', { ascending: false })"));
  assert.doesNotMatch(source, /\.insert\(|\.update\(|\.delete\(|\.rpc\(/);
}
assert.match(contract, /parseCopAccountRead\(copAccount, \{ ownerId: owner/);
assert.match(ui, /CopAccountReadPanel account=\{overview\?\.copAccount\}/);
assert.match(read('src/components/dashboard/InvestorDashboard.tsx'), /CopAccountReadPanel account=\{snapshot\?\.copAccount\}/);
console.log('CTG F02B.7 shared owner-bound posted COP account read, disabled reserves and compatibility: PASS');
