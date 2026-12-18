import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

const manifest = JSON.parse(await readFile(new URL('../src/lib/investment/public-share-previews.json', import.meta.url), 'utf8'));
const offers = await readFile(new URL('../src/lib/investment/share-offerings.ts', import.meta.url), 'utf8');
const ids = [...offers.matchAll(/\{ id: '([^']+)'/g)].map(match => match[1]);
assert.deepEqual(Object.keys(manifest).sort(), ids.sort());
for (const [id, original] of Object.entries(manifest)) {
  await sharp(new URL('../public' + original, import.meta.url).pathname).metadata();
  for (const width of [640, 1200]) {
    const image = new URL(`../public/images/share-previews/${id}-${width}.webp`, import.meta.url);
    const metadata = await sharp(await readFile(image)).metadata();
    assert.equal(metadata.format, 'webp');
    assert.equal(metadata.width, width);
    assert.equal(metadata.height, width * 10 / 16);
  }
}
console.log('Public share previews: PASS');
