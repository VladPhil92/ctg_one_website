import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import ts from 'typescript';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');
const js = ts.transpile(await read('src/data/pisao-photos.ts'), { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { PISAO_PHOTOS, PISAO_PHOTO_GROUP_LABEL } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

assert.equal(PISAO_PHOTOS.length, 7, 'seven PISÁO photos: two from the festival and five from the Mall Plaza venue');
assert.deepEqual(PISAO_PHOTOS.map((p) => p.group), ['festival', 'festival', 'sede', 'sede', 'sede', 'sede', 'sede']);
assert.equal(PISAO_PHOTO_GROUP_LABEL.festival, 'Festival del Patacón 2026');
assert.equal(PISAO_PHOTO_GROUP_LABEL.sede, 'Nuestra sede en Mall Plaza');
assert.equal(new Set(PISAO_PHOTOS.map((p) => p.id)).size, PISAO_PHOTOS.length, 'unique ids');

for (const photo of PISAO_PHOTOS) {
  assert.ok(photo.alt.length >= 30, `${photo.id} has a real description, not an empty alt`);
  assert.match(photo.src, /^\/images\/offerings\/pisao-[a-z0-9-]+\.webp$/);
  const file = await stat(new URL(`public${photo.src}`, root));
  // Optimized derivatives only: the originals are multi-megabyte PNGs and must never ship to the browser.
  assert.ok(file.size > 20_000 && file.size < 400_000, `${photo.id} must be an optimized WebP under 400 KB (is ${file.size})`);
  assert.ok(Number.isInteger(photo.width) && Number.isInteger(photo.height) && photo.width > 0 && photo.height > 0);
}
// Descriptions say only what is visible, and the venue/event come from what the owner stated.
assert.ok(PISAO_PHOTOS.every((p) => !/\b(\d+ ?%|rentabilidad|garantiz|ganancia)\b/i.test(p.alt)), 'photos never carry financial claims');

const [cards, fiche, gallery] = await Promise.all([
  read('src/components/sections/EcosystemUnitCards.tsx'),
  read('src/app/dashboard/invertir/[modalidad]/page.tsx'),
  read('src/components/pisao/PisaoPhotos.tsx'),
]);
assert.match(cards, /unit\.id === 'gastrobar' && <PisaoPhotoCover id="festival-patacon-equipo"/, 'the public PISÁO card shows a PISÁO photo');
assert.match(fiche, /modalidad === 'financiamiento' && <PisaoPhotoGallery/, 'the PISÁO mutuo page shows the gallery');
assert.doesNotMatch(fiche, /modalidad === 'acciones'\) && <PisaoPhotoGallery/, 'the shares page shows the photos inside the Mall Plaza offer card, not as a loose gallery');
const galleries = await read('src/lib/investment/offering-galleries.ts');
for (const photo of PISAO_PHOTOS) assert.ok(galleries.includes(photo.src.split('/').pop().replace('.webp', '')), `${photo.id} is in the Mall Plaza offer gallery`);
const home = await read('src/app/page.tsx');
assert.ok(home.indexOf('<WalletCardsSection />') < home.indexOf('<PataconFestivalGallery />') && home.indexOf('<PataconFestivalGallery />') < home.indexOf('<TechnologyDevelopmentIntro />'), 'festival photos are grouped with business showcases after financial services');
assert.match(gallery, /alt=\{photo\.alt\}/, 'every image renders its description');
console.log('PISÁO photos invariants passed');
