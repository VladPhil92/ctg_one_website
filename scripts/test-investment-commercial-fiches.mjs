import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const source = await read('src/lib/investment/commercial-fiches.ts');
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
const exports = {};
vm.runInNewContext(output.outputText, { exports });
assert.equal(exports.isCommercialMode('acciones'), true);
assert.equal(exports.isCommercialMode('franquicias'), true);
assert.equal(exports.isCommercialMode('financiamiento'), true);
assert.equal(exports.isCommercialMode('__proto__'), false);
assert.equal(exports.isCommercialMode('lotes'), false);
assert.equal(Array.from(exports.commercialFiches.financiamiento.options).join(','), '6 meses,12 meses,24 meses,36 meses,48 meses,60 meses');
assert.match(exports.inquirySubject('Franquicias', 'PISÁO'), /Franquicias.*PISÁO/);
const [page, routes] = await Promise.all([
  read('src/app/dashboard/invertir/[modalidad]/page.tsx'),
  read('src/components/dashboard/InvestmentRoutes.tsx'),
]);
assert.match(page, /auth\.getUser\(\)/);
assert.match(page, /notFound\(\)/);
assert.match(page, /encodeURIComponent\(subject\)/);
assert.doesNotMatch(page, /\.insert\(|\.rpc\(/);
assert.match(routes, /\/inversion\/lotes/);
assert.match(routes, /\/dashboard\/invertir\/\$\{id\}/);
console.log('Commercial investment fiches: PASS');
