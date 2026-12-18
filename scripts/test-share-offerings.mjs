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
assert.equal(shareOfferings.find(x => x.id === 'worldmakers').issuer, 'CTG One Technology S.A.S.');
const gallerySource = await readFile(new URL('../src/lib/investment/offering-galleries.ts', import.meta.url), 'utf8');
for (const name of ['hero-banner', 'gameplay-overview', 'gameplay-build', 'gameplay-science', 'universe-overview']) {
  assert.ok(gallerySource.includes(`/images/offerings/worldmakers-${name}.png`));
  const asset = await readFile(new URL(`../public/images/offerings/worldmakers-${name}.png`, import.meta.url));
  assert.equal(asset.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
}
// Every gallery entry must point to a real, supported image.
const galleryExports = {};
vm.runInNewContext(ts.transpileModule(gallerySource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: galleryExports });
const worldMakersGallery = galleryExports.offeringGalleries.worldmakers;
assert.ok(worldMakersGallery.length >= 14);
assert.equal(new Set(worldMakersGallery.map(image => image.src)).size, worldMakersGallery.length);
for (const { src } of worldMakersGallery) {
  const asset = await readFile(new URL('../public' + src, import.meta.url));
  if (src.endsWith('.webp')) {
    assert.equal(asset.toString('ascii', 0, 4), 'RIFF');
    assert.equal(asset.toString('ascii', 8, 12), 'WEBP');
  } else {
    assert.ok(src.endsWith('.png'));
    assert.equal(asset.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  }
}
console.log('Share offerings: PASS');
