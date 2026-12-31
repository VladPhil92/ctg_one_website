import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [constants, navbar, catalog, page, layout, sitemap] = await Promise.all([
  read('src/lib/constants.ts'),
  read('src/components/Navbar.tsx'),
  read('src/data/products-catalog.ts'),
  read('src/app/products/page.tsx'),
  read('src/app/products/layout.tsx'),
  read('src/app/sitemap.ts'),
]);

const block = (name) => {
  const match = constants.match(new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\] as const;`));
  assert.ok(match, `${name} must exist in constants.`);
  return [...match[1].matchAll(/label: '([^']+)', href: ([^ ]+?) \}/g)].map(([, label, href]) => ({ label, href: href.replace(/^'|',?$|,$/g, '') }));
};

const primary = block('PRIMARY_NAV_ITEMS').map((item) => item.label);
assert.deepEqual(primary, ['Home', 'Investment', 'Wallet', 'Credit', 'Products', 'About', 'Contact'], 'Top bar holds only broad categories; Credit (Vantage) sits in the privileged slot right after Wallet; Investment links to the business showcase and Ecosystem is the dropdown between About and Contact.');
assert.equal(block('PRIMARY_NAV_ITEMS').find((item) => item.label === 'Investment')?.href, '/#oportunidades-societarias');
const credit = block('PRIMARY_NAV_ITEMS').find((item) => item.label === 'Credit');
assert.equal(credit?.href.replace(/^'|'$/g, ''), '/credito-vantage', 'Credit must open the Vantage page.');
assert.ok(!primary.includes('New Vets Care App'), 'Nvet must not be a top-level item.');

const products = block('PRODUCT_NAV_ITEMS');
assert.ok(products.some((item) => item.href === "'/nvetcareapp'" || item.href === '/nvetcareapp'), 'Nvet must be an option inside the Products menu.');
const platforms = block('PLATFORM_NAV_ITEMS');
for (const item of platforms) {
  assert.ok(!products.some((p) => p.href === item.href), `Explore item ${item.label} must not duplicate a Products menu entry.`);
}

assert.match(navbar, /PRODUCT_NAV_ITEMS/, 'Navbar must render the Products dropdown.');
assert.match(navbar, /PLATFORM_NAV_ITEMS/, 'Navbar must render the Explore dropdown.');

// Catalog: every home ecosystem node has a section, and legacy public routes remain linked.
for (const node of ['ai', 'fintech', 'commerce', 'hospitality', 'education', 'health', 'legal', 'beer']) {
  assert.match(catalog, new RegExp(`id: '${node}'`), `Catalog must include the ${node} ecosystem node.`);
}
for (const href of ['/nvetcareapp', '/craft-beer', '/inversion', '/jpvalderrama', '/jpvalderrama/learningcenter', '/valderrama-learning-center', '/ai', '/knowledge', '/ctgotoken', '/rewards']) {
  assert.ok(catalog.includes(`'${href}'`), `Catalog must keep the existing link ${href}.`);
}
assert.ok(catalog.includes('VERTICE_URL') && catalog.includes('CTG_WALLET_URL'), 'Wallet and VÉRTICE keep their canonical origins.');
assert.match(catalog, /getPublicProofStatus\(getCapabilityProof\('ai-layer'\)\)/, 'AI maturity must come from the proof registry.');
assert.doesNotMatch(catalog, /status: 'LIVE'/, 'Catalog statuses must be resolved from governed registries, never hard-coded as LIVE.');

assert.match(page, /ProductsCatalogSection/, 'Products page must render the catalog.');
assert.match(layout, /canonical: 'https:\/\/ctgone\.com\/products'/, 'Products canonical must be preserved.');
assert.match(layout, /application\/ld\+json/, 'Products must expose structured data.');
assert.match(sitemap, /path: '\/products'/, 'Products must remain in the sitemap.');

console.log('Products navigation and catalog invariants verified');
