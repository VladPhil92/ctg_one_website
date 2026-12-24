import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import ts from 'typescript';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

// --- Lógica pura (se transpila quitando imports y con stubs de los textos compartidos) ---
const source = (await read('src/lib/account/activity-center.ts')).replace(/^import .*$/gm, '');
const stubs = `const notificationCopy = { 'investment.payment.reconciled': { title: 'Pago conciliado', detail: 'd1' }, 'investment.payout.confirmed': { title: 'Retiro confirmado', detail: 'd2' } };
const topupStateCopy = s => ({ label: s === 'reconciled' ? 'Acreditada' : 'En verificación', detail: 'x' });\n`;
const js = ts.transpile(stubs + source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const lib = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

assert.equal(lib.formatActivityAmount(123456789, 'COP'), 'COP 1.234.567', 'sin coma flotante, descarta fracciones');
assert.equal(lib.formatActivityAmount(99, 'COP'), 'COP 0');

const ev = (id, at, extra = {}) => ({ id, area: 'money', tone: 'info', title: id, detail: '', at, href: '/dashboard/wallet', ...extra });
const merged = lib.mergeActivity([[ev('a', '2026-12-01T10:00:00Z'), ev('b', '2026-12-03T10:00:00Z')], [ev('a', '2026-12-09T10:00:00Z'), ev('bad', 'nope')]]);
assert.deepEqual(merged.map(e => e.id), ['b', 'a'], 'dedupe por id, descarta fechas inválidas, más reciente primero');
assert.equal(merged.find(e => e.id === 'a').at, '2026-12-01T10:00:00Z', 'gana la primera fuente');
assert.equal(lib.mergeActivity([[ev('old', '2026-01-01T00:00:00Z'), ev('p', '2025-01-01T00:00:00Z', { pending: true })]])[0].id, 'p', 'los pendientes van primero');
assert.equal(lib.mergeActivity([Array.from({ length: 80 }, (_, i) => ev('e' + i, new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()))]).length, lib.ACTIVITY_LIMIT);

assert.equal(lib.countUnseenActivity([ev('a', '2026-12-01T10:00:00Z'), ev('b', '2026-12-03T10:00:00Z')], null), 2);
assert.equal(lib.countUnseenActivity([ev('a', '2026-12-01T10:00:00Z'), ev('b', '2026-12-03T10:00:00Z')], '2026-12-02T00:00:00Z'), 1);
assert.equal(lib.countUnseenActivity([ev('p', '2020-01-01T00:00:00Z', { pending: true })], '2030-01-01T00:00:00Z'), 1, 'lo pendiente no se apaga con "visto"');
assert.equal(lib.countUnseenActivity([ev('a', '2026-12-01T10:00:00Z')], 'basura'), 1);

// Agrupación por día de Bogotá: 2026-12-02T03:00Z sigue siendo 1 de diciembre allá (UTC-5).
const groups = lib.groupActivityByDay([ev('x', '2026-12-02T03:00:00Z'), ev('y', '2026-12-02T01:00:00Z'), ev('z', '2026-12-01T10:00:00Z')]);
assert.equal(groups.length, 1);
assert.equal(groups[0].day, '2026-12-01');

assert.deepEqual(lib.eventsFromDocumentReminder({ needsDocument: false }, '2026-12-23T00:00:00Z'), []);
assert.equal(lib.eventsFromDocumentReminder({ needsDocument: true, closureGraceEndsAt: '2026-12-30T12:00:00Z' }, '2026-12-23T00:00:00Z')[0].pending, true);
assert.equal(lib.eventsFromDocumentReminder({ needsDocument: true }, '2026-12-23T00:00:00Z').length, 0, 'sin recordatorio ni cierre no hay aviso');

const topups = lib.eventsFromTopups([{ id: 't1', rail: 'bank_transfer', amountCents: 5000000, reference: 'r', state: 'reconciled', rejectionReason: null, createdAt: '2026-12-01T00:00:00Z', resolvedAt: '2026-12-02T00:00:00Z' }]);
assert.equal(topups[0].at, '2026-12-02T00:00:00Z');
assert.match(topups[0].detail, /COP 50\.000/);

const ok = { ownerId: 'u1', asOf: '2026-12-23T00:00:00Z', partial: false, events: [ev('a', '2026-12-01T10:00:00Z')] };
assert.equal(lib.isActivityFeed(ok, 'u1'), true);
assert.equal(lib.isActivityFeed(ok, 'u2'), false, 'otro dueño se rechaza');
assert.equal(lib.isActivityFeed({ ...ok, events: [ev('a', '2026-12-01T10:00:00Z', { href: '//evil.example' })] }, 'u1'), false, 'sin redirecciones abiertas');
assert.equal(lib.isActivityFeed({ ...ok, events: [ev('a', '2026-12-01T10:00:00Z', { area: 'x' })] }, 'u1'), false);

// --- Fronteras del servidor y de la interfaz ---
const route = await read('src/app/api/dashboard/activity-center/route.ts');
assert.match(route, /createAuthenticatedRequestContext/);
assert.match(route, /transport !== 'cookie'/, 'solo sesión por cookie');
assert.doesNotMatch(route, /\.(insert|update|upsert|delete)\(|export async function (POST|PATCH|PUT|DELETE)/, 'solo lectura');
assert.doesNotMatch(route, /createAdminClient/, 'el servicio con rol de servicio vive en el lector acotado al usuario');
assert.match(route, /\.eq\('user_id', user\.id\)/);
const notices = await read('src/lib/investment/status-notices-server.ts');
assert.equal((notices.match(/\.eq\('user_id', userId\)/g) ?? []).length, 3, 'cada consulta con rol de servicio se limita al usuario');
assert.match(await read('src/app/api/dashboard/status-notices/route.ts'), /readStatusNotices/);

const css = await read('src/components/dashboard/ActivityCenter.module.css');
assert.match(css, /prefers-reduced-motion: no-preference/, 'animaciones solo con movimiento permitido');
assert.match(css, /forced-colors: active/);
assert.doesNotMatch(css, /animation:[^;]*infinite/, 'sin animaciones infinitas');
const bell = await read('src/components/dashboard/ActivityBell.tsx');
for (const needle of [/aria-expanded/, /aria-controls/, /role="dialog"/, /Escape/, /aria-label=\{label\}/, /aria-live="polite"/]) assert.match(bell, needle);
assert.match(await read('src/components/dashboard/InvestorDashboard.tsx'), /<ActivityBell /);
for (const f of ['src/app/dashboard/actividad/page.tsx', 'src/app/dashboard/actividad/loading.tsx']) await access(new URL('../' + f, import.meta.url));
const actPage = await read('src/app/dashboard/actividad/page.tsx');
assert.match(actPage, /redirect\(`\/iniciar-sesion\?next=\$\{encodeURIComponent\(nextPath\)\}`\)/, 'el inicio de sesión conserva el destino del enlace del correo');
assert.match(actPage, /parseActivityAreaParam\(params\.area\)/);

// Correos de avisos -> centro de actividad: el enlace lleva solo un área conocida y nunca datos.
assert.equal(lib.parseActivityAreaParam('invest'), 'invest');
assert.equal(lib.parseActivityAreaParam(['portfolio', 'money']), 'portfolio');
for (const bad of ['all', '__proto__', '<script>', '', undefined, null, 5, ['x']]) assert.equal(lib.parseActivityAreaParam(bad), null, `área inválida ignorada: ${String(bad)}`);
const emailWorker = await read('scripts/lib/interest-email-core.mjs');
assert.match(emailWorker, /\/dashboard\/actividad\?origen=correo&area=\$\{area\}/);
assert.match(emailWorker, /activityUrl\('invest'\)/);
assert.match(emailWorker, /activityUrl\('portfolio'\)/);
assert.match(emailWorker, /\/dashboard\/kyc/, 'el aviso de validación sigue yendo directo a subir el documento');

// --- «Leído» entre dispositivos (migración 0193): marca monotónica, solo del dueño, con respaldo local ---
assert.equal(lib.parseSeenThrough('2026-12-01T10:00:00Z'), '2026-12-01T10:00:00.000Z');
assert.equal(lib.parseSeenThrough('basura'), null);
assert.equal(lib.parseSeenThrough(null), null);
assert.equal(lib.latestSeenThrough('2026-12-02T00:00:00Z', '2026-12-01T00:00:00Z'), '2026-12-02T00:00:00.000Z', 'gana la más reciente (local)');
assert.equal(lib.latestSeenThrough('2026-12-01T00:00:00Z', '2026-12-03T00:00:00Z'), '2026-12-03T00:00:00.000Z', 'gana la más reciente (servidor)');
assert.equal(lib.latestSeenThrough(null, '2026-12-03T00:00:00Z'), '2026-12-03T00:00:00.000Z');
assert.equal(lib.latestSeenThrough('2026-12-03T00:00:00Z', 'x'), '2026-12-03T00:00:00.000Z', 'un valor remoto inválido no borra lo local');
assert.equal(lib.latestSeenThrough(null, null), null);

const migration = await read('supabase/migrations/20261223200000_0193_activity_center_read_state.sql');
for (const must of ['enable row level security', 'force row level security', 'using (user_id = (select auth.uid()))', 'greatest(s.seen_through, excluded.seen_through)',
  "least(p_seen_through, now() + interval '5 minutes')", 'set search_path = \'\'']) assert.ok(migration.includes(must), '0193 debe incluir: ' + must);
assert.match(migration, /revoke all on public\.activity_center_read_state from public, anon, authenticated, service_role/);
assert.doesNotMatch(migration.replace(/revoke[^;]*;/gi, ''), /grant (insert|update|delete|all)[^;]*activity_center_read_state/i, 'sin escritura directa desde el navegador');
assert.doesNotMatch(migration, /\bdelete from\b|\bdrop table\b|\btruncate\b/i, 'no borra datos');
assert.doesNotMatch(migration, /user_id uuid[^,]*,\s*--.*param|p_user_id/, 'ninguna función acepta el id de usuario');
const seenRoute = await read('src/app/api/dashboard/activity-center/seen/route.ts');
assert.match(seenRoute, /transport !== 'cookie'/);
assert.match(seenRoute, /sameOrigin\(request\)/, 'la escritura valida el origen');
assert.match(seenRoute, /rpc\('mark_activity_center_seen', \{ p_seen_through/);
assert.doesNotMatch(seenRoute, /createAdminClient|user_id|userId/, 'el usuario sale de la sesión, no del cuerpo');
const hook = await read('src/components/dashboard/useActivityFeed.ts');
assert.match(hook, /latestSeenThrough/);
assert.match(hook, /localStorage\.setItem/, 'el «visto» local sigue funcionando sin servidor');
assert.match(hook, /\/api\/dashboard\/activity-center\/seen/);
const schema = await read('src/lib/observability/schema-version.ts');
assert.ok(Number(/EXPECTED_DATABASE_MIGRATION = '(\d+)'/.exec(schema)?.[1]) >= 194, 'el contrato de esquema cubre la migración 0194 o una posterior');
assert.match(await read('.github/workflows/ci.yml'), /scripts\/activity-center-read-state-db-test\.sql/);

console.log('Activity center invariants: PASS');
