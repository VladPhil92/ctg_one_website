import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [lib, onchain, settlement, route] = await Promise.all([
  read('src/lib/wallet-crypto-amounts.ts'),
  read('src/lib/wallet-crypto-onchain.ts'),
  read('src/lib/wallet-crypto-settlement.ts'),
  read('src/app/api/wallet/crypto-quotes/route.ts'),
]);

const out = ts.transpileModule(lib, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const exports = {};
vm.runInNewContext(out.outputText, { exports, BigInt, Number, String, Map, Error, Math, RegExp }, { timeout: 2000 });
const { copToCents, normalizePrice, cryptoUnitsForCop, unitsToDecimalString, usdCentsForUnits, receivedCoversExpected, numericColumnToText, parseDecimalToUnits } = exports;
const big = n => BigInt(n);

// COP -> integer cents, never rounded silently.
assert.equal(copToCents('1234.56'), big(123456));
assert.equal(copToCents(1000), big(100000));
assert.equal(copToCents(1234.5), big(123450));
for (const bad of ['1000.005', 1e21, -5, 'abc', '', 0.1 + 0.2, undefined, null, Number.NaN, '1e3']) assert.throws(() => copToCents(bad), undefined, String(bad));

// Prices keep the provider's decimals exactly (12 max, half-up beyond) and refuse exponents.
assert.equal(normalizePrice(250000000.12).text, '250000000.12');
assert.equal(normalizePrice('4012.5').text, '4012.5');
assert.equal(normalizePrice('1.0000000000005').text, '1.000000000001');
assert.throws(() => normalizePrice(1e-7));
assert.throws(() => normalizePrice(0));

// 1000 COP at 250,000,000 COP/BTC is exactly 400 sats.
const price = normalizePrice(250000000);
assert.equal(cryptoUnitsForCop(big(100000), price.scaled, 8), big(400));
assert.equal(unitsToDecimalString(big(400), 8), '0.000004');
// Never rounds down: 1000 COP at 300,000,000 is 333.33 sats -> 334.
assert.equal(cryptoUnitsForCop(big(100000), normalizePrice(300000000).scaled, 8), big(334));
// Exactly divisible amounts do not gain a spare unit.
assert.equal(cryptoUnitsForCop(big(100000), normalizePrice(250000000).scaled, 8), big(400));
// Stablecoin, 6 decimals: 100,000 COP at 4,000 COP/USDT = 25 USDT.
assert.equal(unitsToDecimalString(cryptoUnitsForCop(big(10000000), normalizePrice(4000).scaled, 6), 6), '25');
// The credited value is never above what the units are worth at the locked price.
for (const [cents, p, d] of [[123457, '98765432.101234567', 8], [1, '1', 6], [999999999, '3999.99', 6]]) {
  const px = normalizePrice(p);
  const units = cryptoUnitsForCop(big(cents), px.scaled, d);
  assert.ok(units * px.scaled * big(100) >= big(cents) * (big(10) ** big(d + 12)), `covers ${cents}`);
}
// USD display: 400 sats at 60,000 USD = 0.24 USD.
assert.equal(usdCentsForUnits(big(400), normalizePrice(60000).scaled, 8), big(24));

// On-chain comparison is exact: one unit short is a shortfall, with no tolerance.
assert.equal(receivedCoversExpected(big(400), 8, '0.00000400'), true);
assert.equal(receivedCoversExpected(big(399), 8, '0.00000400'), false);
assert.equal(receivedCoversExpected(big('4000000000000'), 18, '0.00000400'), true);
assert.equal(receivedCoversExpected(big('3999999999999'), 18, '0.00000400'), false);
assert.equal(receivedCoversExpected(big(25000000), 6, '25.000000'), true);
assert.equal(receivedCoversExpected(big(24999999), 6, '25.000000'), false);
assert.throws(() => receivedCoversExpected(big(1), 19, '1'));

// numeric(40,18) column read as JSON number: exact at 8 decimals, otherwise refused.
assert.equal(numericColumnToText(0.000004), '0.00000400');
assert.equal(numericColumnToText(1e-8), '0.00000001');
assert.equal(numericColumnToText('25.000000'), '25.000000');
assert.throws(() => numericColumnToText(0.1 + 0.2));
assert.throws(() => numericColumnToText(0));
assert.throws(() => numericColumnToText(1e8));
assert.equal(parseDecimalToUnits('0.1', 18), big('100000000000000000'));
assert.throws(() => parseDecimalToUnits('0.1234567890123456789', 18));

// No floating point left on the paths that can credit money.
assert.doesNotMatch(onchain, /amountAtLeast|toDecimalString|Number\(toDecimalString/);
assert.doesNotMatch(onchain, /sats \/ 100_000_000|received = 0/);
assert.match(onchain, /receivedCoversExpected\(/);
assert.match(onchain, /receivedAmount: string \| null/);
assert.match(settlement, /numericColumnToText\(claim\.crypto_amount_expected\)/);
assert.doesNotMatch(settlement, /expectedAmount: Number\(/);
assert.match(settlement, /amountProblem/);
assert.doesNotMatch(route, /roundCryptoAmount|toFixed\(|Math\.round\(Number\(body/);
assert.match(route, /p_crypto_amount: cryptoAmountText/);
assert.match(route, /p_price_cop: priceCop\.text/);
assert.match(route, /cryptoUnitsForCop\(/);

console.log('wallet crypto integer amount invariants passed');
