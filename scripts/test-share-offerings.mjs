import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/investment/share-offerings.ts', import.meta.url), 'utf8');
const exports = {};
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports });
const { shareOfferings, parseShareTenths, sharePriceCOP } = exports;
assert.equal(shareOfferings.length, 6);
assert.equal(new Set(shareOfferings.map(x => x.id)).size, 6);
for (const [index, cap, price] of [[0,30,4600000],[1,50,4850000],[2,50,3500000],[3,30,4600000],[4,20,10800000],[5,50,5300000]]) {
  const offer = shareOfferings[index];
  assert.equal(offer.maxPercent, cap);
  assert.equal(offer.pricePerPercentCOP, price);
  assert.equal(parseShareTenths('0,1', cap), 1);
  assert.equal(sharePriceCOP(price, 1), price / 10);
  assert.equal(sharePriceCOP(price, parseShareTenths('1', cap)), price);
  assert.equal(parseShareTenths(String(cap), cap), cap * 10);
  assert.equal(parseShareTenths(String(cap + 1), cap), null);
}
assert.equal(sharePriceCOP(5_300_000, 500), 265_000_000);
for (const value of ['', '0', '-1', '0.01', '1e2', 'Infinity']) assert.equal(parseShareTenths(value, 30), null);
console.log('Share offerings: PASS');
