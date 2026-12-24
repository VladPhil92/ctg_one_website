import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const dir = new URL('../supabase/migrations/', import.meta.url);
const file = (await readdir(dir)).find(f => f.includes('_0195_share_purchases'));
assert.ok(file, 'migration 0195 exists');
const [sql, offers, lib, userRoute, proofRoute, adminRoute, adminProof, panel, schema] = await Promise.all([
  readFile(new URL(file, dir), 'utf8'),
  read('src/lib/investment/share-offerings.ts'),
  read('src/lib/investment/share-purchases.ts'),
  read('src/app/api/dashboard/share-purchases/route.ts'),
  read('src/app/api/dashboard/share-purchases/[id]/proof/route.ts'),
  read('src/app/api/admin/share-purchases/route.ts'),
  read('src/app/api/admin/share-purchases/[id]/proof/route.ts'),
  read('src/components/dashboard/SharePurchasePanel.tsx'),
  read('src/lib/observability/schema-version.ts'),
]);

// Seeds mirror the commercial ceilings in share-offerings.ts (DB is authoritative for money, code is the display copy).
const entityByOffering = { 'pisao-mall-plaza': 'PISAO', 'pisao-bocagrande': 'PISAO', 'ctg-pub-sincelejo': 'PISAO', 'ctg-suites-floridablanca': 'CTG_SUITES', 'big-day-tota': 'CTG_SUITES', worldmakers: 'CTG_ONE_TECH' };
for (const m of offers.matchAll(/\{ id: '([a-z0-9-]+)'[^}]*?maxPercent: (\d+), pricePerPercentCOP: ([\d_]+)/g)) {
  const [, id, max, price] = m;
  const seed = new RegExp(`\\('${id}', ${Number(max) * 10}, ${price.replaceAll('_', '')}, '${entityByOffering[id]}'\\)`);
  assert.match(sql, seed, `inventory seed for ${id} matches share-offerings.ts and the payment-entity rule`);
}

// Off by default, no browser access, server-only functions.
assert.match(sql, /enabled boolean not null default false/, 'offerings default off');
assert.ok(!/insert into public\.share_payment_destinations[^;]*instructions/i.test(sql), 'no payment destination is seeded with instructions');
assert.match(sql, /revoke all on public\.share_offering_inventory[\s\S]*from public, anon, authenticated, service_role/);
assert.ok(!/grant[^;]*to (anon|authenticated|public)/i.test(sql.replace(/revoke[^;]*;/gi, '')), 'no browser grants');
assert.ok(!/grant (insert|update|delete)[^;]*on public\.share_/i.test(sql), 'service_role only reads tables directly; writes go through RPCs');
for (const t of ['share_offering_inventory', 'share_payment_destinations', 'share_purchases', 'share_purchase_events']) {
  assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security`), `${t} RLS`);
}
for (const fn of ['create_share_purchase_server', 'confirm_share_purchase_payment_server', 'close_share_purchase_server', 'set_share_offering_enabled_server', 'set_share_payment_destination_server']) {
  assert.match(sql, new RegExp(`create function public\\.${fn}[\\s\\S]*?security definer set search_path = ''`), `${fn} is security definer with empty search_path`);
}
assert.match(sql, /for update;[\s\S]*SHARE_NOT_AVAILABLE/, 'availability is checked under a row lock');
assert.match(sql, /amount_cop \* 10 = price_per_percent_cop \* tenths/, 'integer money invariant');
assert.match(sql, /SHARE_AMOUNT_MISMATCH/, 'confirmation requires the exact amount');
assert.match(sql, /interval '48 hours'/, '48 h reservation');
assert.match(sql, /share_purchase_events_no_update[\s\S]*share_purchase_events_no_delete/, 'events append-only');
assert.ok(!/delete from public\.share_purchases/i.test(sql), 'no hard delete of purchases');
assert.ok(!/wallet|ledger/i.test(sql.replace(/--.*$/gm, '').replace(/comment on[^;]*;/gi, '')), 'no wallet/ledger writes');
assert.ok(Number(/EXPECTED_DATABASE_MIGRATION = '(\d+)'/.exec(schema)?.[1]) >= 195, 'schema contract covers migration 0195 or later');

// Routes: origin check, auth, no price from the browser, super admin gate.
assert.match(userRoute, /sameOrigin\(request\)/);
assert.match(userRoute, /acceptRisk !== true/, 'risk acknowledgement required');
assert.ok(!/price|amount/i.test(/const body[\s\S]*?\n/.exec(userRoute)?.[0] ?? ''), 'browser cannot set price or amount');
assert.match(userRoute, /\.eq\('user_id', auth\.user\.id\)/, 'own purchases only');
assert.match(proofRoute, /sameOrigin\(request\)/);
assert.match(proofRoute, /\.eq\('user_id', user\.id\)/);
assert.match(adminRoute, /requireSuperAdmin/);
assert.match(adminRoute, /sameOrigin\(request\)/);
assert.match(adminProof, /requireSuperAdmin/);
assert.match(adminProof, /view_share_purchase_proof/);
assert.match(lib, /SHARE_RISK_ACK_VERSION/);
assert.match(panel, /SHARE_RISK_TEXT/);
assert.match(panel, /!inventory\?\.open\) return null/, 'panel hidden unless the offering is open');
console.log('Share purchase invariants passed.');
