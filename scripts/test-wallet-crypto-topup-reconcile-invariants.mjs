import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [sql, route, page, nav, middleware, ci, schema] = await Promise.all([
  read('supabase/migrations/20261223050000_0192_wallet_crypto_topup_ledger_reconciliation.sql'),
  read('src/app/api/admin/wallet/crypto-topups/route.ts'),
  read('src/app/admin/finance/crypto-topups/page.tsx'),
  read('src/components/admin/AdminNav.tsx').then(async nav => nav + await read('src/lib/admin/sections.ts')),
  read('src/lib/supabase/middleware.ts'),
  read('.github/workflows/ci.yml'),
  read('src/lib/observability/schema-version.ts'),
]);

// Database: one posting routine, balanced ledger entry, unique tx reference, cache == ledger.
assert.match(sql, /function private\._post_wallet_crypto_topup_credit/);
assert.match(sql, /_wallet_ledger_assert_balanced\(v_entry_id\)/);
assert.match(sql, /'blockchain', 'tx_hash', v_claim\.normalized_tx_hash/);
assert.match(sql, /CRYPTO_TOPUP_COMPATIBILITY_CACHE_DRIFT/);
assert.match(sql, /CRYPTO_TOPUP_RECEIVED_AMOUNT_INSUFFICIENT/);
assert.match(sql, /CRYPTO_TOPUP_AUTO_SETTLEMENT_BINDING_REQUIRED/);
assert.match(sql, /_assert_investment_server_actor\(p_actor_user_id, null, false, true\)/g);
// Both manual functions must be SUPER_ADMIN-only and service-role-only.
assert.equal((sql.match(/_assert_investment_server_actor\(p_actor_user_id, null, false, true\)/g) ?? []).length, 2);
for (const fn of ['reconcile_wallet_crypto_topup_server(uuid, uuid, numeric, text)', 'reject_wallet_crypto_topup_server(uuid, uuid, text)', 'confirm_wallet_crypto_topup_server(uuid, integer, numeric, jsonb)']) {
  assert.ok(sql.includes(`revoke all on function public.${fn}\n  from public, anon, authenticated, service_role;`), `${fn} revoke`);
  assert.ok(sql.includes(`grant execute on function public.${fn}\n  to service_role;`), `${fn} grant`);
}
assert.match(sql, /revoke all on function private\._post_wallet_crypto_topup_credit[^;]*from public, anon, authenticated, service_role;/);
assert.doesNotMatch(sql, /grant execute on function private\./);
assert.match(sql, /length\(btrim\(coalesce\(p_note, ''\)\)\) < 10/);
assert.match(sql, /length\(btrim\(coalesce\(p_reason, ''\)\)\) < 10/);
// No floating-point money arithmetic in the migration.
assert.doesNotMatch(sql, /\bfloat\b|double precision|::real/i);

// API: SUPER_ADMIN + MFA for writes, same-origin, bounded body, decimal string amounts.
assert.match(route, /investment_role !== 'SUPER_ADMIN'/);
assert.match(route, /authorize\(request, true\)/);
assert.match(route, /assurance\?\.currentLevel !== 'aal2'/);
assert.match(route, /origin !== new URL\(allowedOrigin\)\.origin/);
assert.match(route, /MAX_BODY_BYTES/);
assert.match(route, /DECIMAL_AMOUNT = \/\^\\d\{1,22\}\(\\\.\\d\{1,18\}\)\?\$\//);
assert.doesNotMatch(route, /parseFloat|Number\(received|Number\(input\.receivedAmount/);
assert.match(route, /reconcile_wallet_crypto_topup_server/);
assert.match(route, /reject_wallet_crypto_topup_server/);
assert.doesNotMatch(route, /proof_storage_path|createSignedUrl/);

// UI + access: SUPER_ADMIN only, in the menu and in the middleware gate.
assert.ok(nav.includes("{ href: '/admin/finance/crypto-topups', label: 'Recargas cripto', roles: ['SUPER_ADMIN'] }"));
assert.ok(middleware.includes("{ prefix:'/admin/finance/crypto-topups', roles:['SUPER_ADMIN'] }"));
assert.match(page, /\/api\/admin\/wallet\/crypto-topups/);
assert.match(page, /Un pago incompleto nunca se acredita/);

// Migration metadata and the disposable-database proof are wired.
assert.ok(Number(/EXPECTED_DATABASE_MIGRATION = '(\d+)'/.exec(schema)?.[1]) >= 194, 'el contrato de esquema cubre la migración 0194 o una posterior');
assert.ok(Number(/EXPECTED_DATABASE_MIGRATION_COUNT = (\d+)/.exec(schema)?.[1]) >= 193, 'el conteo de migraciones no retrocede');
assert.match(ci, /scripts\/wallet-crypto-topup-reconcile-db-test\.sql/);

console.log('wallet crypto top-up reconciliation invariants passed');
