import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const [sql, admin, comments, feed, model, page, schema] = await Promise.all([
  read('supabase/migrations/20261221210000_0181_project_transparency.sql'),
  read('src/app/api/admin/transparency/route.ts'),
  read('src/app/api/dashboard/transparency/comments/route.ts'),
  read('src/app/api/dashboard/transparency/route.ts'),
  read('src/lib/transparency/model.ts'),
  read('src/app/dashboard/transparencia/page.tsx'),
  read('src/lib/observability/schema-version.ts'),
]);

for (const t of ['project_updates', 'project_update_comments', 'project_impact_metrics']) {
  assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`), `${t} RLS`);
}
assert.match(sql, /status text not null default 'PENDING'/, 'comments default PENDING');
assert.ok(!/grant[^;]*\b(insert|update|delete)\b[^;]*to authenticated/i.test(sql), 'browsers get no write grant');
assert.ok(!/grant[^;]*\bdelete\b[^;]*service_role/i.test(sql), 'no hard delete grant');
assert.match(sql, /status = 'PUBLISHED'/);
assert.ok(Number(/EXPECTED_DATABASE_MIGRATION = '(\d+)'/.exec(schema)?.[1]) >= 181, 'schema contract covers migration 0181 or later');

assert.match(admin, /requireSuperAdmin/, 'admin route is superadmin-gated');
assert.match(admin, /admin_audit_log/, 'admin actions are audited');
assert.ok(!/\.delete\(/.test(admin), 'no hard delete in admin route');
assert.match(comments, /status: 'PENDING'/, 'comments are inserted PENDING');
assert.match(comments, /RATE_LIMITED/, 'comments are rate limited');
assert.match(comments, /FORBIDDEN_ORIGIN/, 'comment POST checks origin');
assert.match(feed, /'PUBLISHED'/, 'feed only reads published updates');
assert.ok(!/profiles'\)\.select\('[^']*email/.test(comments + feed), 'no emails exposed');
assert.match(page, /no es una oferta, una promesa de rentabilidad/, 'disclaimer present');
assert.match(model, /Inversor/, 'author label hides surnames');

// Behavioural check of the text sanitiser and author label.
const ts = (await import('typescript')).default;
const out = ts.transpileModule(model.replace(/^import .*$/m, "const shareOfferings = [];"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const m = { exports: {} }; new Function('exports', 'module', out)(m.exports, m);
assert.equal(m.exports.cleanText('  hola  ', 2, 10), 'hola');
assert.equal(m.exports.cleanText('x', 2, 10), null);
assert.equal(m.exports.cleanText(5, 1, 10), null);
assert.equal(m.exports.authorLabel('María Pérez Gómez'), 'Inversor María');
assert.equal(m.exports.authorLabel(null), 'Inversor CTG One');
console.log('Project transparency invariants passed.');

// Behind Render's proxy request.url carries the internal host, so comparing Origin to it rejects
// every real browser POST (403 FORBIDDEN_ORIGIN). Mutating admin/participation routes must use sameOrigin().
for (const p of [
  'src/app/api/admin/transparency/route.ts',
  'src/app/api/admin/accelerate-rewards/route.ts',
  'src/app/api/admin/ctgo-missions/route.ts',
  'src/app/api/dashboard/transparency/comments/route.ts',
]) {
  const src = await read(p);
  assert.match(src, /sameOrigin\(request\)/, `${p} uses sameOrigin`);
  assert.ok(!/new URL\(request\.url\)\.host/.test(src), `${p} must not compare Origin to the proxied request host`);
}

// Editing: text/kind (updates) and figures (metrics) can change; offering, status and published date cannot; every edit is audited.
assert.match(admin, /action === 'edit_update'[\s\S]*?update\(\{ title, body, kind: b\.kind \}\)/, 'edit_update only changes title, body and kind');
assert.match(admin, /edit_project_update/, 'update edits are audited');
assert.match(admin, /action === 'edit_metric'[\s\S]*?update\(\{ label, value, unit, as_of: asOf \}\)/, 'edit_metric only changes label, value, unit and cutoff date');
assert.match(admin, /edit_project_metric/, 'metric edits are audited');
