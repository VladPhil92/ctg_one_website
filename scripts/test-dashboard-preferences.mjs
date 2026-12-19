import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const source = await read('src/lib/account/dashboard-preferences.ts');
const js = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { DEFAULT_DASHBOARD_PREFERENCES: defaults, isDashboardPreferences, readDashboardPreferences, formatDashboardDate } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
assert.equal(isDashboardPreferences(defaults), true);
for (const bad of [null, [], {}, { ...defaults, timeZone: 'invalid' }, { ...defaults, density: 'invalid' }, { ...defaults, role: 'admin' }]) {
  assert.equal(isDashboardPreferences(bad), false);
  assert.equal(readDashboardPreferences({ dashboard_preferences_v1: bad }).configured, false);
}
const custom = { language: 'en', timeZone: 'UTC', density: 'compact', inbox: 'unread' };
assert.deepEqual(readDashboardPreferences({ dashboard_preferences_v1: custom }), { preferences: custom, configured: true });
assert.equal(formatDashboardDate('invalid', defaults), null);
assert.notEqual(formatDashboardDate('2026-12-19T01:00:00Z', defaults), formatDashboardDate('2026-12-19T01:00:00Z', custom));
const route = await read('src/app/api/dashboard/preferences/route.ts');
for (const boundary of ['sameOrigin(request)', "auth.transport !== 'cookie'", 'isDashboardPreferences(body)', 'auth.supabase.auth.updateUser', 'private, no-store']) assert.ok(route.includes(boundary));
console.log('Dashboard preferences: PASS');
