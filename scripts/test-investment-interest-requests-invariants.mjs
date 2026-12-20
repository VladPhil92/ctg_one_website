import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const sql = read('supabase/migrations/20261220000000_0173_investment_interest_requests.sql');
const need = (src, fragment, label) => assert.ok(src.includes(fragment), `${label} missing invariant: ${fragment}`);

// --- Database contract (0173) ---
need(sql, "alter table public.investment_interest_requests enable row level security;", '0173');
need(sql, "revoke all on public.investment_interest_requests from public, anon, authenticated, service_role;", '0173');
need(sql, "grant select on public.investment_interest_requests to service_role;", '0173');
need(sql, "create unique index investment_interest_requests_one_open_per_offering", '0173');
need(sql, "unique (user_id, idempotency_key)", '0173');
need(sql, "raise exception 'INVESTMENT_INTEREST_EVENTS_APPEND_ONLY'", '0173');
need(sql, "public.get_investment_role() <> 'SUPER_ADMIN'", '0173');
need(sql, "pg_advisory_xact_lock", '0173');
need(sql, "INTEREST_OPEN_LIMIT", '0173');
need(sql, "INTEREST_RATE_LIMIT", '0173');
need(sql, "if p_to_status = 'WITHDRAWN' then raise exception 'INTEREST_TRANSITION_NOT_ALLOWED'", '0173');
need(sql, "'transition_investment_interest_request'", '0173');
for (const fn of [
  'submit_investment_interest_request_server(uuid, text, text, text, integer, bigint, integer, text, text)',
  'withdraw_investment_interest_request_server(uuid, uuid)',
  'transition_investment_interest_request_server(uuid, uuid, text, text, boolean)',
]) {
  need(sql, `grant execute on function public.${fn}\n  to service_role;`, '0173');
}
assert.ok(!/grant[^;]*\bto\b[^;]*\b(authenticated|anon|public)\b/i.test(sql.replace(/revoke[^;]*;/gi, '')), '0173 must not grant anything to browser roles');
assert.ok(!/float|double precision|numeric\(/i.test(sql), '0173 must use integer money columns only');

// --- Pure request builder (server-side price authority) ---
const load = async (p) => {
  const js = ts.transpile(read(p), { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 })
    .replace(/from '\.\/([a-z-]+)'/g, (_, m) => `from '${m === 'commercial-fiches' ? 'data:text/javascript;base64,' + Buffer.from(ts.transpile(read('src/lib/investment/commercial-fiches.ts'), { module: ts.ModuleKind.ESNext })).toString('base64') : m === 'share-offerings' ? 'data:text/javascript;base64,' + Buffer.from(ts.transpile(read('src/lib/investment/share-offerings.ts'), { module: ts.ModuleKind.ESNext })).toString('base64') : 'data:text/javascript;base64,' + Buffer.from(ts.transpile(read('src/lib/investment/private-financing.ts'), { module: ts.ModuleKind.ESNext })).toString('base64')}'`);
  return import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
};
const { countUnseenInterestUpdates, summarizeInterestFunnel, buildInterestRequest, allowedInterestTransitions, adminInterestTransitions, isOpenInterestStatus, buildInterestPreview, isInterestPreview } = await load('src/lib/investment/interest-requests.ts');
const key = 'idem-12345678';

const shares = buildInterestRequest({ modality: 'acciones', offering: 'pisao-bocagrande', percentage: '2,5', idempotencyKey: key, amount: 1 });
assert.equal(shares.p_share_tenths, 25);
assert.equal(shares.p_quoted_amount_cop, 4_850_000 * 25 / 10, 'amount is derived by the server, never taken from the client');
assert.equal(buildInterestRequest({ modality: 'acciones', offering: 'pisao-bocagrande', percentage: '50,1', idempotencyKey: key }), null);
assert.equal(buildInterestRequest({ modality: 'acciones', offering: 'nope', percentage: '1', idempotencyKey: key }), null);
assert.equal(buildInterestRequest({ modality: 'acciones', offering: 'pisao-bocagrande', percentage: '1' }), null, 'idempotency key is mandatory');
assert.equal(buildInterestRequest({ modality: 'franquicias', offering: 'PISÁO La Casa del Patacón', idempotencyKey: key }).p_offering_key, 'franquicia-pisao-la-casa-del-patacon');
assert.equal(buildInterestRequest({ modality: 'franquicias', offering: 'Otra marca', idempotencyKey: key }), null);
const fin = buildInterestRequest({ modality: 'financiamiento', amount: 10_000_000, term: 24, idempotencyKey: key });
assert.equal(fin.p_offering_key, 'financiamiento-24m');
assert.equal(buildInterestRequest({ modality: 'financiamiento', amount: 50_000, term: 24, idempotencyKey: key }), null);
assert.equal(buildInterestRequest({ modality: 'financiamiento', amount: 10_000_000.5, term: 24, idempotencyKey: key }), null);
assert.equal(buildInterestRequest({ modality: 'financiamiento', amount: 10_000_000, term: 18, idempotencyKey: key }), null);
assert.equal(buildInterestRequest({ modality: 'acciones', offering: 'pisao-bocagrande', percentage: '1', idempotencyKey: key, message: 'x'.repeat(501) }), null);
assert.equal(buildInterestRequest(null), null);

// --- Status machine mirrors SQL ---
assert.deepEqual(allowedInterestTransitions('WITHDRAWN'), []);
assert.deepEqual(allowedInterestTransitions('CLOSED_DECLINED'), []);
assert.ok(!adminInterestTransitions('SUBMITTED').includes('WITHDRAWN'), 'admins cannot withdraw on behalf of users');
assert.equal(isOpenInterestStatus('CONTACTED'), true);
assert.equal(isOpenInterestStatus('WITHDRAWN'), false);

// --- Dashboard preview: ownership, bounded counts, minimal projection and ordering ---
const owner = 'owner-one';
const rows = [
  { id: 'a', user_id: owner, offering_label: 'PISÁO', status: 'SUBMITTED', updated_at: '2026-12-19T15:00:00Z', message: 'private', quoted_amount_cop: 100 },
  { id: 'b', user_id: owner, offering_label: 'CTG Craft Beer', status: 'CONTACTED', updated_at: '2026-12-20T15:00:00Z' },
  { id: 'c', user_id: owner, offering_label: 'Franquicia', status: 'WITHDRAWN', updated_at: '2026-12-18T15:00:00Z' },
  { id: 'd', user_id: owner, offering_label: 'Financiamiento', status: 'CLOSED_DECLINED', updated_at: '2026-12-17T15:00:00Z' },
];
const preview = buildInterestPreview(owner, rows);
assert.deepEqual([preview.consulted, preview.open, preview.closed], [4, 2, 2]);
assert.deepEqual(preview.recent.map(item => item.id), ['b', 'a', 'c']);
assert.deepEqual(Object.keys(preview.recent[1]).sort(), ['id', 'offeringLabel', 'status', 'updatedAt']);
assert.equal(isInterestPreview(preview, owner), true);
assert.equal(isInterestPreview(preview, 'other-owner'), false);
assert.equal(isInterestPreview({ ...preview, open: 0, closed: 4 }, owner), false);
assert.equal(isInterestPreview({ ...preview, recent: [preview.recent[0], preview.recent[0], preview.recent[2]] }, owner), false);
assert.equal(isInterestPreview({ ...preview, recent: [{ ...preview.recent[0], status: 'UNKNOWN' }, ...preview.recent.slice(1)] }, owner), false);
assert.equal(buildInterestPreview(owner, [...rows, { ...rows[0], id: 'e', user_id: 'other-owner' }]), null);
assert.equal(buildInterestPreview(owner, [{ ...rows[0], updated_at: 'bad date' }]), null);
assert.equal(buildInterestPreview(owner, [rows[0], rows[0]]), null);
assert.equal(buildInterestPreview(owner, Array(51).fill(rows[0])), null);
assert.deepEqual(buildInterestPreview(owner, []), { ownerId: owner, consulted: 0, open: 0, closed: 0, recent: [] });

// --- Unseen updates and funnel metrics ---
const ev = (t, toStatus = 'IN_REVIEW') => ({ createdAt: t, toStatus });
assert.equal(countUnseenInterestUpdates([{ events: [ev('2026-12-20T10:00:00Z', 'SUBMITTED')] }], null), 0, 'submission alone is not news');
assert.equal(countUnseenInterestUpdates([{ events: [ev('2026-12-20T10:00:00Z', 'SUBMITTED'), ev('2026-12-20T12:00:00Z')] }], null), 1);
assert.equal(countUnseenInterestUpdates([{ events: [ev('2026-12-20T10:00:00Z', 'SUBMITTED'), ev('2026-12-20T12:00:00Z')] }], '2026-12-20T13:00:00Z'), 0);
assert.equal(countUnseenInterestUpdates([{ events: [ev('2026-12-20T10:00:00Z', 'SUBMITTED'), ev('2026-12-20T12:00:00Z', 'WITHDRAWN')] }], null), 0, 'own withdrawal is not news');
const f = summarizeInterestFunnel([
  { modality: 'acciones', status: 'CLOSED_FORMALIZED', createdAt: '2026-12-20T00:00:00Z', firstResponseAt: '2026-12-20T02:00:00Z' },
  { modality: 'acciones', status: 'CLOSED_DECLINED', createdAt: '2026-12-20T00:00:00Z', firstResponseAt: '2026-12-20T04:00:00Z' },
  { modality: 'financiamiento', status: 'SUBMITTED', createdAt: '2026-12-20T00:00:00Z', firstResponseAt: null },
]);
assert.equal(f.total, 3); assert.equal(f.medianResponseHours, 3); assert.equal(f.formalizationRatePct, 50);
assert.equal(f.byModality.financiamiento.open, 1);
assert.equal(summarizeInterestFunnel([]).medianResponseHours, null);

// --- Route boundaries ---
const userRoute = read('src/app/api/dashboard/investment-interests/route.ts');
need(userRoute, "if (!sameOrigin(request))", 'user route');
need(userRoute, ".eq('user_id', auth.user.id)", 'user route');
const summaryBranch = userRoute.split("searchParams.get('view') === 'summary'")[1]?.split('const { data: rows, error }')[0];
assert.ok(summaryBranch, 'summary branch is available');
need(summaryBranch, ".select('id, user_id, offering_label, status, updated_at')", 'summary projection');
need(summaryBranch, ".eq('user_id', auth.user.id)", 'summary ownership');
assert.ok(!/quoted_amount_cop|user_note|investment_interest_request_events|\.rpc\(/.test(summaryBranch), 'summary must exclude amounts, notes, history and mutations');
need(userRoute, "p_user_id: auth.user.id", 'user route');
assert.ok(!userRoute.includes('internal_note'), 'user route must never read the internal note');
const adminRoute = read('src/app/api/admin/investment/interests/route.ts');
need(adminRoute, "investmentProfile?.investment_role !== 'SUPER_ADMIN'", 'admin route');
need(adminRoute, "p_actor_user_id: context.userId", 'admin route');
need(read('src/lib/supabase/middleware.ts'), "prefix:'/admin/inversion/solicitudes', roles:['SUPER_ADMIN']", 'middleware');
need(read('src/components/dashboard/InterestRequestsList.tsx'), 'window.localStorage.setItem(`${INTEREST_SEEN_STORAGE_KEY}:${ownerId}`', 'list');
need(adminRoute, 'fetchAll<', 'admin route');
console.log('investment interest requests invariants passed');
