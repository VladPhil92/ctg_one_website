import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const home = read('src/app/page.tsx');
const section = read('src/components/sections/WalletCardsSection.tsx');
const route = read('src/app/api/wallet/card-waitlist/route.ts');
const sql = read('supabase/migrations/20261221140022_0178_wallet_card_waitlist.sql');
assert.match(home, /<PrivateFinancingSection \/>\s*<WalletCardsSection \/>/);
assert.match(section, /Abre tu cuenta en CTG, paga, ahorra e invierte/);
assert.match(section, /En desarrollo/);
assert.match(section, /No implica compra, pago, depósito ni aprobación/);
for (const model of ['black', 'titanium', 'pearl']) {
  const bytes = readFileSync(new URL('../public/images/wallet/ctg-one-' + model + '.webp', import.meta.url));
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
}
assert.match(route, /createAuthenticatedRequestContext\(request\)/);
assert.match(route, /\.insert\(\{ user_id: user.id \}\)/);
assert.match(route, /error.code !== '23505'/);
assert.match(route, /\.delete\(\)\.eq\('user_id', user.id\)/);
assert.match(route, /X-CTG-Waitlist/);
assert.match(sql, /user_id uuid primary key references auth.users\(id\) on delete cascade/);
assert.match(sql, /enable row level security/);
assert.match(sql, /revoke all on table public.wallet_card_waitlist from public, anon, authenticated/);
assert.equal((sql.match(/\(select auth.uid\(\)\) = user_id/g) ?? []).length, 3);
assert.doesNotMatch(sql, /grant .* to anon|security definer/i);
console.log('Wallet cards placement, assets, consent, idempotency and ownership invariants passed');
