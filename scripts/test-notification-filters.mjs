import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const source = await readFile(new URL('../src/lib/account/notification-filters.ts', import.meta.url), 'utf8');
const js = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { filterNotifications } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const items = [
  { id: '1', kind: 'investment.payment.reconciled', readAt: null },
  { id: '2', kind: 'investment.payout.confirmed', readAt: '2026-01-01' },
  { id: '3', kind: 'investment.payment.reconciled', readAt: '2026-01-02' },
];
assert.equal(filterNotifications(items, 'all', 'all').length, 3);
assert.deepEqual(filterNotifications(items, 'unread', 'all').map(x => x.id), ['1']);
assert.deepEqual(filterNotifications(items, 'read', 'investment.payment.reconciled').map(x => x.id), ['3']);
assert.equal(filterNotifications(items, 'unread', 'investment.payout.confirmed').length, 0);
assert.equal(items.length, 3);
console.log('Notification filters passed');
