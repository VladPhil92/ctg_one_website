import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const js = ts.transpile(await read('src/lib/account/kyc-progress.ts'), { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { kycProgress, kycProgressSummary } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

const statuses = (...args) => kycProgress(...args).map(step => `${step.key}:${step.status}`);
assert.deepEqual(statuses('not_submitted'), ['document:current', 'review:todo', 'verified:todo']);
assert.deepEqual(statuses('pending'), ['document:done', 'review:current', 'verified:todo']);
assert.deepEqual(statuses('verified'), ['document:done', 'review:done', 'verified:done']);
assert.deepEqual(statuses('rejected'), ['document:done', 'review:failed', 'verified:todo']);
// Right after sending, the screen shows "in review" even before the profile refreshes.
assert.deepEqual(statuses('not_submitted', true), ['document:done', 'review:current', 'verified:todo']);

// Fail closed: only the exact value 'verified' shows the final step as done. Unknown, empty or odd values never do.
for (const odd of [undefined, null, '', 'VERIFIED', 'approved', 'verified ', 42]) {
  assert.ok(!kycProgress(odd).some(step => step.key === 'verified' && step.status === 'done'), `${String(odd)} must not show verified`);
}
for (const status of ['not_submitted', 'pending', 'rejected']) {
  assert.ok(!kycProgress(status).some(step => step.key === 'verified' && step.status === 'done'), `${status} must not show verified`);
}
// Every status the domain defines has a mapping.
const domain = await read('src/types/domain.ts');
for (const status of /export type KycStatus = ([^;]+);/.exec(domain)[1].match(/'(\w+)'/g).map(s => s.replaceAll("'", ''))) {
  assert.equal(kycProgress(status).length, 3, `${status} needs a mapping`);
}
assert.match(kycProgressSummary('pending'), /Revisión: en curso/);
assert.match(kycProgressSummary('rejected'), /Revisión: requiere atención/);

const [progress, guide, page, css] = await Promise.all([
  read('src/components/dashboard/KycProgress.tsx'), read('src/components/dashboard/KycUnlockGuide.tsx'),
  read('src/app/dashboard/kyc/page.tsx'), read('src/components/dashboard/KycVisual.module.css'),
]);
// Presentation only: no data access in the new component; the guide keeps its facts and promises no timing.
assert.doesNotMatch(progress, /fetch\(|\.rpc\(|supabase|createClient/i);
assert.match(guide, /export const KYC_UNLOCKS/);
assert.equal((guide.match(/\bUNLOCK_ICONS = \[/g) ?? []).length, 1);
assert.doesNotMatch(guide.replace(/\/\/.*$/gm, ''), /\b\d+\s*(horas|hora|días|dia|minutos|h\b)|garantiz|inmediat/i);
// The page shows the progress and its real submission rules are untouched.
assert.match(page, /<KycProgress status=\{kycStatus\} justSubmitted=\{justSubmitted\} \/>/);
for (const fragment of ["rpc('record_identity_consent')", "rpc('begin_kyc_submission')", "rpc('finalize_kyc_submission'", 'MAX_FILE_BYTES = 8 * 1024 * 1024', 'Cada archivo debe pesar menos de 8MB.']) {
  assert.ok(page.includes(fragment), `kyc page lost: ${fragment}`);
}
// Selected-file feedback is display only (size check on submit is still the real one).
assert.match(page, /onChange=\{\(event\) => \{ const file = event\.target\.files\?\.\[0\] \?\? null; setPicked\(file\); onChange\(file\); \}\}/);
// Accessibility.
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /forced-colors: active/);
assert.match(progress, /aria-current=\{step\.status === 'current' \? 'step' : undefined\}/);

console.log('kyc progress visual invariants passed');
