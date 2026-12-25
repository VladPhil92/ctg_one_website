import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const js = ts.transpile(await read('src/lib/account/topup-progress.ts'), { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { topupProgress, topupProgressSummary } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

const statuses = state => topupProgress(state).map(step => `${step.key}:${step.status}`);
assert.deepEqual(statuses('submitted'), ['sent:done', 'verified:current', 'credited:todo']);
assert.deepEqual(statuses('verified'), ['sent:done', 'verified:done', 'credited:current']);
assert.deepEqual(statuses('reconciled'), ['sent:done', 'verified:done', 'credited:done']);
assert.deepEqual(statuses('rejected'), ['sent:done', 'rejected:failed']);

// Only a reconciled claim may show the credit step as done: progress never implies money moved earlier.
for (const state of ['submitted', 'verified', 'rejected']) {
  assert.ok(!topupProgress(state).some(step => step.key === 'credited' && step.status === 'done'), `${state} must not show credited as done`);
}
// Every claim state defined by the domain has a progress mapping (a new state must be handled here).
const states = (await read('src/lib/account/topup-claims.ts')).match(/export type TopupClaimState = ([^;]+);/)[1].match(/'(\w+)'/g).map(s => s.replaceAll("'", ''));
for (const state of states) assert.ok(topupProgress(state).length >= 2, `${state} needs a progress mapping`);
// The summary does not rely on color alone.
assert.match(topupProgressSummary('submitted'), /Verificada: en curso/);
assert.match(topupProgressSummary('rejected'), /Rechazada: no aprobada/);

// Presentation-only: no data access, no financial calls, no invented timing promises.
const [howTo, progress, claims, css, page] = await Promise.all([
  read('src/components/dashboard/TopupHowTo.tsx'), read('src/components/dashboard/TopupProgress.tsx'),
  read('src/components/dashboard/TopupClaimsStatus.tsx'), read('src/components/dashboard/TopupVisual.module.css'),
  read('src/app/dashboard/depositos/page.tsx'),
]);
for (const [name, source] of [['TopupHowTo', howTo], ['TopupProgress', progress]]) {
  assert.doesNotMatch(source, /fetch\(|\.rpc\(|supabase|createAdminClient|amountCents|balance/i, `${name} must stay presentational`);
}
assert.equal((howTo.match(/title: '/g) ?? []).length, 4, 'the guide has four steps');
assert.doesNotMatch(howTo, /minuto|segundo|\bhora|inmediat|al instante|24 ?h|días? hábiles?/i, 'the guide must not promise timing');
// The amount in verification stays separate from the available balance and the state copy is kept.
assert.match(claims, /En verificación: \{cop\(view\.pendingCents\)\}/);
assert.match(claims, /topupStateCopy\(claim\.state\)/);
assert.match(claims, /<TopupProgress state=\{claim\.state\} \/>/);
// Accessibility: reduced motion, forced colors, step semantics.
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /forced-colors: active/);
assert.match(progress, /aria-current=\{step\.status === 'current' \? 'step' : undefined\}/);
// The guide only appears where the form does, and the existing flow is untouched.
assert.match(page, /WALLET_MANUAL_COP_TOPUP_CONFIGURED && kycVerified && <TopupHowTo \/>/);
assert.match(page, /\/api\/wallet\/deposits/);
assert.match(page, /<TopupClaimsStatus userId=\{userId\} refreshKey=\{claimsRefresh\} \/>/);

console.log('top-up progress visual invariants passed');
