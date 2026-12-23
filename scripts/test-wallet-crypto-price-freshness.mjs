import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [gate, market, topups, card] = await Promise.all([
  read('src/lib/wallet-crypto-price-freshness.ts'),
  read('src/lib/wallet-crypto-market.ts'),
  read('src/lib/wallet-crypto-topups.ts'),
  read('src/components/dashboard/DirectCryptoTopupCard.tsx'),
]);

const out = ts.transpileModule(gate, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const exports = {};
vm.runInNewContext(out.outputText, { exports, Number, Date, Math }, { timeout: 2000 });
const { assessPriceFreshness } = exports;

const now = Date.UTC(2026, 11, 23, 12, 0, 0);
const sec = Math.floor(now / 1000);
const MAX = 900;

const fresh = assessPriceFreshness(sec - 30, now, MAX);
assert.equal(fresh.ok, true);
assert.equal(fresh.ageSeconds, 30);
assert.equal(fresh.priceUpdatedAt, new Date((sec - 30) * 1000).toISOString());
assert.equal(assessPriceFreshness(sec - MAX, now, MAX).ok, true, 'exactly at the limit is accepted');
assert.equal(assessPriceFreshness(sec - MAX - 1, now, MAX).code, 'CRYPTO_MARKET_PRICE_STALE');
assert.equal(assessPriceFreshness(undefined, now, MAX).code, 'CRYPTO_MARKET_PRICE_TIMESTAMP_MISSING');
assert.equal(assessPriceFreshness(null, now, MAX).code, 'CRYPTO_MARKET_PRICE_TIMESTAMP_MISSING');
for (const bad of ['1766491200', 0, -5, 1.5, Number.NaN, Infinity, {}, [], true]) {
  assert.equal(assessPriceFreshness(bad, now, MAX).code, 'CRYPTO_MARKET_PRICE_TIMESTAMP_INVALID', String(bad));
}
assert.equal(assessPriceFreshness(sec + 30, now, MAX).ok, true, 'small clock skew tolerated');
assert.equal(assessPriceFreshness(sec + 3600, now, MAX).code, 'CRYPTO_MARKET_PRICE_TIMESTAMP_INVALID', 'far-future provider time refused');

// The gate is actually used, the provider timestamp is what gets stored, and the cache is short.
assert.match(market, /assessPriceFreshness\(row\.last_updated_at, now, WALLET_CRYPTO_MARKET_MAX_PRICE_AGE_SECONDS\)/);
assert.match(market, /if \(!freshness\.ok\) throw new Error\(freshness\.code\)/);
assert.match(market, /fetchedAt: freshness\.priceUpdatedAt/);
assert.doesNotMatch(market, /fetchedAt: new Date\(\)\.toISOString\(\)/);
assert.match(market, /stillFresh/);
const cacheSeconds = Number(/WALLET_CRYPTO_MARKET_CACHE_SECONDS = (\d+) \* ?(\d+)?/.exec(topups)?.slice(1).filter(Boolean).reduce((a, b) => a * Number(b), 1));
assert.ok(cacheSeconds > 0 && cacheSeconds <= 300, `price cache must be at most 5 minutes, got ${cacheSeconds}s`);
assert.match(topups, /WALLET_CRYPTO_MARKET_MAX_PRICE_AGE_SECONDS = 15 \* 60/);
assert.match(card, /startsWith\('CRYPTO_MARKET_'\)/);

console.log('wallet crypto price freshness invariants passed');
