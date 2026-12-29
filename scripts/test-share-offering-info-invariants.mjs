import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const [info, offers, page, catalog] = await Promise.all([
  read('src/lib/investment/share-offering-info.ts'),
  read('src/lib/investment/share-offerings.ts'),
  read('src/app/dashboard/invertir/[modalidad]/[id]/page.tsx'),
  read('src/components/dashboard/ShareOfferingCatalog.tsx'),
]);

const offerIds = [...offers.matchAll(/\{ id: '([a-z0-9-]+)'/g)].map(m => m[1]);
assert.ok(offerIds.length >= 6, 'offers parsed');
for (const id of offerIds) assert.ok(new RegExp(`'${id}':`).test(info), `info entry for ${id}`);

// Payment entity rule from the owner: PISÁO + CTG Craft Beer -> PISÁO; hotels -> CTG Suites; World Makers -> CTG One Technology.
const entityOf = (id) => new RegExp(`'${id}': pending\\('([^']+)'`).exec(info)?.[1];
for (const id of ['pisao-mall-plaza', 'pisao-bocagrande', 'ctg-pub-sincelejo']) assert.equal(entityOf(id), 'PISÁO', id);
for (const id of ['ctg-suites-floridablanca', 'big-day-tota']) assert.equal(entityOf(id), 'CTG Suites S.A.S.', id);
assert.equal(entityOf('worldmakers'), 'CTG One Technology S.A.S.');

// No invented content: every entry starts as pending; sales/projections are gated by stage.
assert.ok(!/valuation:\s*\{/.test(info.replace(/export type[\s\S]*?;\n/g, '')), 'no hard-coded valuation');
assert.match(info, /showSales: info\.stage === 'OPERATING'/);
assert.match(info, /showProjection: info\.stage === 'NOT_DEPLOYED'/);
assert.match(info, /https:\\\/\\\//, 'document links limited to https or internal paths');

assert.match(page, /isSupabaseConfigured/);
assert.match(page, /redirect\(`\/iniciar-sesion/, 'auth required');
assert.match(page, /Participar en utilidades/);
assert.match(page, /no es una oferta pública ni una promesa de rentabilidad/);
assert.match(page, /robots: \{ index: false/);
assert.match(catalog, /\/dashboard\/invertir\/acciones\/\$\{offer\.id\}/, 'catalog links to the info page');

// Chamber of Commerce certificates attached to the Mall Plaza sheet: files exist and are merged, not replaced.
const { access } = await import('node:fs/promises');
for (const f of ['certificado-existencia-representacion-legal-2026-04-28.pdf', 'matricula-mercantil-2026-04-28.pdf']) {
  await access(new URL(`../public/documents/grupo-pisao/${f}`, import.meta.url));
  assert.ok(info.includes(`/documents/grupo-pisao/${f}`), `${f} referenced`);
}
assert.match(info, /registryDocuments: Record<string, LegalDocument\[\]> = \{\s*'pisao-mall-plaza': GRUPO_PISAO_DOCS,/);
// RUT de CTG Suites: contiene datos personales de contacto, por eso no está en /public y se sirve solo con sesión.
await access(new URL('../private-documents/ctg-suites/rut-2025-11-19.pdf', import.meta.url));
for (const id of ['ctg-suites-floridablanca', 'big-day-tota']) assert.match(info, new RegExp(`'${id}': CTG_SUITES_DOCS`), id);
const docRoute = await read('src/app/api/dashboard/offering-documents/[name]/route.ts');
assert.match(docRoute, /createAuthenticatedRequestContext/, 'documents route requires a session');
assert.match(docRoute, /Object\.hasOwn\(DOCUMENTS, name\)/, 'documents route is allowlisted');
assert.ok(!info.includes('/documents/ctg-suites'), 'RUT is not publicly hosted');
assert.match(info, /documents: \[\.\.\.base\.documents,/, 'published profile adds to registry documents');
console.log('Share offering info invariants passed.');
