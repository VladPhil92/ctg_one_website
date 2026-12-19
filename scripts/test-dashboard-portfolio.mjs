import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const transpile = source => ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const dataUrl = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const financial = transpile(await readFile('src/lib/account/financial-snapshot.ts', 'utf8'));
const portfolio = transpile(await readFile('src/lib/account/portfolio.ts', 'utf8'))
  .replace('./financial-snapshot', dataUrl(financial));
const { buildPortfolio, isPortfolioSnapshot, normalizePortfolioSearch } = await import(dataUrl(portfolio));
const row = { id: 'a', participant_user_id: 'owner', is_ctg_internal: false, lot_id: 'lot',
  capital_committed_cents: 100, lot: { code: 'L-1', beer_style: 'Porter' } };
const businesses = buildPortfolio([row, { ...row, id: 'b', capital_committed_cents: 200 }], 'owner');
assert.equal(businesses[0].capitalCents, 300);
assert.equal(businesses[0].lots.length, 1);
assert.equal(businesses[0].lots[0].allocations, 2);
assert.equal(buildPortfolio([row, row], 'owner'), null);
assert.equal(buildPortfolio([row], 'other'), null);
assert.equal(buildPortfolio([{ ...row, is_ctg_internal: true }], 'owner'), null);
assert.equal(buildPortfolio([{ ...row, capital_committed_cents: -1 }], 'owner'), null);
assert.deepEqual(buildPortfolio([], 'owner'), []);
const snapshot = { ownerId: 'owner', asOf: new Date().toISOString(), businesses };
assert.equal(isPortfolioSnapshot(snapshot, 'owner'), true);
assert.equal(isPortfolioSnapshot(snapshot, 'other'), false);
console.log('Dashboard consolidated portfolio: PASS');

assert.equal(normalizePortfolioSearch('L-001'), 'l-001');
assert.notEqual(normalizePortfolioSearch('L-001'), normalizePortfolioSearch('L-002'));
assert.equal(normalizePortfolioSearch('Cervezá'), 'cerveza');
