import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

const src = await readFile(new URL('../src/lib/participation/ranks.ts', import.meta.url), 'utf8');
const exports = {};
vm.runInNewContext(ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
  { exports, Date, Number, Object, Math }, { timeout: 2000 });
const { computeParticipation } = exports;
const now = new Date('2026-12-21T00:00:00Z');

const none = computeParticipation({ accountCreatedAt: null, committedCents: null, qualifiedReferrals: null, now });
assert.equal(none.points, 0);
assert.equal(none.rank, 'Explorador');
assert.equal(none.tenureMonths, null);

const mid = computeParticipation({ accountCreatedAt: '2026-06-01T00:00:00Z', committedCents: 600_000_000, qualifiedReferrals: 1, now });
assert.equal(mid.tenureMonths, 6);
assert.deepEqual([mid.tenure.level, mid.capital.level, mid.referrals.level], [2, 2, 1]);
assert.equal(mid.rank, 'Socio');
assert.equal(mid.nextRank, 'Embajador');
assert.equal(mid.pointsToNextRank, 2);

const top = computeParticipation({ accountCreatedAt: '2024-01-01T00:00:00Z', committedCents: 9_000_000_000, qualifiedReferrals: 9, now });
assert.equal(top.rank, 'Embajador');
assert.equal(top.nextRank, null);

// Valores inválidos nunca suben de rango.
const bad = computeParticipation({ accountCreatedAt: 'x', committedCents: -5, qualifiedReferrals: 1.5, now });
assert.equal(bad.points, 0);

// Frontera de día del mes.
assert.equal(computeParticipation({ accountCreatedAt: '2026-09-22T00:00:00Z', committedCents: 0, qualifiedReferrals: 0, now }).tenureMonths, 2);

const page = await readFile(new URL('../src/app/dashboard/participacion/page.tsx', import.meta.url), 'utf8');
assert.ok(!/service_role|createAdminClient/.test(page), 'La página no usa credenciales de servicio.');
assert.ok(/no otorgan dinero, CTGO ni descuentos/.test(page), 'Debe aclarar que los rangos no otorgan beneficios aún.');
console.log('Investor participation invariants passed.');
