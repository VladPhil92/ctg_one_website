import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/investment/private-financing.ts', import.meta.url), 'utf8');
const js = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 });
const { privateFinancing, isValidFinancingAmount, illustrativeMonthlyAmount, effectiveAnnualRate } =
  await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
assert.deepEqual(privateFinancing.terms, [12, 24, 36]);
assert.equal((effectiveAnnualRate(privateFinancing.monthlyRate) * 100).toFixed(2), '42.58');
const publicSection = await readFile(new URL('../src/components/sections/PrivateFinancingSection.tsx', import.meta.url), 'utf8');
assert.match(publicSection, /Proposed monthly interest/);
assert.match(publicSection, /riesgo de incumplimiento/);
assert.equal(illustrativeMonthlyAmount(100_000), 3_000);
assert.equal(illustrativeMonthlyAmount(1_000_000), 30_000);
assert.equal(illustrativeMonthlyAmount(100_000_000), 3_000_000);
for (const invalid of [0, 99_999, 100_000_001, 100_000.5, NaN, Infinity]) {
  assert.equal(isValidFinancingAmount(invalid), false);
  assert.equal(illustrativeMonthlyAmount(invalid), null);
}
const page = await readFile(new URL('../src/app/page.tsx', import.meta.url), 'utf8');
assert.match(page, /<AccountValueSection \/>\s*<PrivateFinancingSection \/>/);
console.log('Private financing preview: PASS');
