import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const source = await readFile(new URL('../src/lib/account/dashboard-preferences.ts', import.meta.url), 'utf8');
const js = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { isDashboardPreferences, readDashboardPreferences, DEFAULT_DASHBOARD_PREFERENCES: defaults } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const valid = { version: 1, locale: 'es', density: 'compact', notificationPreview: false };
assert.equal(isDashboardPreferences(valid), true);
for (const value of [null, [], {}, { ...valid, locale: 'fr' }, { ...valid, version: 2 }, { ...valid, density: 'bad' }, { ...valid, notificationPreview: 'false' }, { ...valid, role: 'admin' }]) {
  assert.equal(isDashboardPreferences(value), false);
}
assert.deepEqual(readDashboardPreferences({ dashboard_preferences: valid, role: 'user' }), { ...valid, emailInterestNotices: true });
const withEmail = { ...valid, emailInterestNotices: false };
assert.equal(isDashboardPreferences(withEmail), true);
assert.equal(isDashboardPreferences({ ...valid, emailInterestNotices: 'no' }), false);
assert.deepEqual(readDashboardPreferences({ dashboard_preferences: withEmail }), withEmail);
assert.equal(defaults.emailInterestNotices, true);
assert.deepEqual(readDashboardPreferences({ dashboard_preferences: { role: 'admin' } }), defaults);
assert.notEqual(readDashboardPreferences(null), defaults);
console.log('Dashboard preferences contracts passed');
