import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const js = ts.transpile(await read('src/lib/account/recovery-progress.ts'), { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { recoveryProgress, recoveryProgressSummary } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

const states = status => recoveryProgress(status).map(step => `${step.key}:${step.status}`);
assert.deepEqual(states('open'), ['request:done', 'review:current', 'answer:todo']);
assert.deepEqual(states('in_review'), ['request:done', 'review:current', 'answer:todo']);
assert.deepEqual(states('closed'), ['request:done', 'review:done', 'answer:done']);
// Fail closed: only the exact status 'closed' shows the answer as done.
for (const odd of [undefined, null, '', 'CLOSED', 'closed ', 'resolved', 'recovery_guidance', 42]) {
  assert.ok(!recoveryProgress(odd).some(step => step.key === 'answer' && step.status === 'done'), `${String(odd)} must not show an answer`);
}
assert.match(recoveryProgressSummary('open'), /Revisión: en curso/);

const [page, form, progress, css, lib] = await Promise.all([
  read('src/app/dashboard/identity-recovery/page.tsx'), read('src/components/security/IdentityRecoveryForm.tsx'),
  read('src/components/dashboard/RecoveryProgress.tsx'), read('src/components/dashboard/RecoveryVisual.module.css'),
  read('src/lib/account/recovery-progress.ts'),
]);
// The page keeps every sentence of its guidance: it only gains the area shell.
for (const sentence of ['Recuperación de identidad', 'Solicita orientación si tu documento está vinculado a otra cuenta o perdiste acceso al correo anterior.', 'La solicitud requiere revisión y no transfiere la identidad.', '«¿Olvidaste tu contraseña?»']) {
  assert.ok(page.includes(sentence), `page lost: ${sentence}`);
}
assert.match(page, /data-area="identity" className=\{`\$\{styles\.page\}/);
// The form keeps its endpoint, reasons, labels and submit rules.
for (const fragment of ["'/api/account/identity-recovery'", "method: 'POST'", 'duplicate_identity', 'lost_email', 'Documento vinculado a otra cuenta', 'Sin acceso al correo anterior', 'Solicitar revisión', "item.status === 'closed'", 'disabled={busy}', 'recovery_guidance', 'unable_to_verify']) {
  assert.ok(form.includes(fragment), `form lost: ${fragment}`);
}
assert.match(form, /<RecoveryProgress status=\{item\.status\} \/>/);
// Presentation layer: no data access, no timing promises, honors reduced motion and forced colors.
assert.doesNotMatch(progress, /fetch\(|\.rpc\(|supabase|createClient/i);
assert.doesNotMatch(lib + page, /\b\d+\s*(horas|hora|días|dia|minutos)\b|garantiz|inmediat/i);
assert.doesNotMatch(css, /url\(|@import/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /forced-colors: active/);
assert.match(progress, /aria-current=\{step\.status === 'current' \? 'step' : undefined\}/);
console.log('recovery visual invariants passed');
