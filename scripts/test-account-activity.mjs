import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/account/activity.ts', import.meta.url), 'utf8');
const js = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { buildAccountActivity, filterAccountActivity, searchAccountActivity } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const items = buildAccountActivity({
  walletCurrency: 'COP',
  transactions: [
    { id: '1', type: 'deposit', amount_cents: 10000, status: 'approved', created_at: '2026-12-18T10:00:00Z' },
    { id: '2', type: 'purchase', amount_cents: 500, status: 'pending', created_at: '2026-12-19T10:00:00Z' },
  ],
  payments: [
    { id: 'deposit-1', title: 'Recarga aprobada', detail: '', amount: 10000, date: '2026-12-18T10:00:00Z' },
    { id: 'credit-1', title: 'Liquidación', detail: '', amount: 200, date: '2026-12-17T10:00:00Z' },
  ],
  investments: [{ id: '1', title: 'Participación', detail: 'Lote', amount: 5000, date: '2026-12-16T10:00:00Z' }],
});
assert.equal(items.length, 4, 'Deposits must not be duplicated');
assert.equal(items[0].status, 'pending');
assert.equal(items[1].status, 'approved');
assert.equal(filterAccountActivity(items, 'wallet').length, 2);
assert.equal(filterAccountActivity(items, 'investment').length, 2);
assert.equal(filterAccountActivity(items, 'all').length, 4);
assert.deepEqual(buildAccountActivity({ transactions: [], payments: [], investments: [], walletCurrency: 'COP' }), []);
assert.equal(searchAccountActivity(items, 'participacion', 'recorded').length, 1);
assert.equal(searchAccountActivity(items, 'COP', 'pending').length, 1);
assert.equal(searchAccountActivity(items, 'recarga', 'pending').length, 0);
assert.equal(searchAccountActivity(items, '  ', 'all').length, items.length);
assert.equal(searchAccountActivity(filterAccountActivity(items, 'wallet'), '', 'recorded').length, 0);
console.log('Account activity timeline and search: PASS');
