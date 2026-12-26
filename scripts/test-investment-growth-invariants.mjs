import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const src = ts.transpile(await readFile('src/lib/account/investment-growth.ts', 'utf8'), { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { buildInvestmentGrowth, buildGrowthSeries, formatBp } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

// Pablo's real case: $100.000 mutuo, $6.000 interest paid (cents).
const g = buildInvestmentGrowth({ lotsCommittedCents: 0, mutuoInvestedCents: 10_000_000, interestPaidCents: 600_000, interestRemainingCents: 1_400_000 });
assert.equal(g.capitalCents, 10_000_000);
assert.equal(g.gainCents, 600_000);
assert.equal(g.totalCents, 10_600_000);
assert.equal(g.yieldBp, 600);
assert.equal(g.collectedBp, 3000);
assert.equal(formatBp(600), '6 %');
assert.equal(formatBp(1255), '12,5 %');
assert.equal(formatBp(999), '9,9 %');
// Lots count as capital but not in the yield base.
const l = buildInvestmentGrowth({ lotsCommittedCents: 5_000_000, mutuoInvestedCents: 10_000_000, interestPaidCents: 600_000, interestRemainingCents: 0 });
assert.equal(l.totalCents, 15_600_000); assert.equal(l.yieldBp, 600); assert.equal(l.collectedBp, 10000);
// No mutuo or schedule -> no percentages invented.
const n = buildInvestmentGrowth({ lotsCommittedCents: 5_000_000, mutuoInvestedCents: 0, interestPaidCents: 0, interestRemainingCents: 0 });
assert.equal(n.yieldBp, null); assert.equal(n.collectedBp, null); assert.equal(n.totalCents, 5_000_000);
// Invalid input fails closed.
for (const bad of [-1, 1.5, NaN, Number.MAX_SAFE_INTEGER + 2, '1', null])
  assert.equal(buildInvestmentGrowth({ lotsCommittedCents: 0, mutuoInvestedCents: bad, interestPaidCents: 0, interestRemainingCents: 0 }), null);
assert.equal(buildInvestmentGrowth({ lotsCommittedCents: Number.MAX_SAFE_INTEGER, mutuoInvestedCents: 1, interestPaidCents: 0, interestRemainingCents: 0 }), null);
// Pending interest is never part of the total.
assert.equal(g.totalCents, g.capitalCents + g.gainCents);
// Series: starts at capital, steps with each paid day, must reconcile exactly.
const tl = [{ date: '2026-11-20', cents: 300_000 }, { date: '2026-12-20', cents: 300_000 }];
const gs = buildInvestmentGrowth({ lotsCommittedCents: 0, mutuoInvestedCents: 10_000_000, interestPaidCents: 600_000, interestRemainingCents: 1_400_000, interestTimeline: tl });
assert.deepEqual(gs.series.map(p => p.totalCents), [10_000_000, 10_300_000, 10_600_000]);
assert.equal(gs.series[0].date, null);
assert.equal(g.series, null); // no timeline -> no chart
assert.equal(buildGrowthSeries(10_000_000, tl, 500_000), null); // does not reconcile -> hidden
assert.equal(buildGrowthSeries(10_000_000, [{ date: '2026-11-20', cents: 0 }], 0), null);
console.log('Investment growth card: PASS');
