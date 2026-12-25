import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const js = ts.transpile(await read('src/lib/account/mfa-progress.ts'), { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { mfaProgress, mfaProgressSummary } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

const states = input => mfaProgress(input).map(step => `${step.key}:${step.status}`);
assert.deepEqual(states({ aal2: true, hasVerifiedFactor: true, enrolling: false }), ['authenticator:done', 'code:done', 'session:done']);
assert.deepEqual(states({ aal2: false, hasVerifiedFactor: true, enrolling: false }), ['authenticator:done', 'code:current', 'session:todo']);
assert.deepEqual(states({ aal2: false, hasVerifiedFactor: false, enrolling: true }), ['authenticator:current', 'code:todo', 'session:todo']);
assert.deepEqual(states({ aal2: false, hasVerifiedFactor: false, enrolling: false }), ['authenticator:current', 'code:todo', 'session:todo']);
// Fail closed: only a real aal2 === true shows the protected session as done.
for (const aal2 of [false, undefined, null, 'true', 1]) {
  for (const hasVerifiedFactor of [true, false]) {
    assert.ok(!mfaProgress({ aal2, hasVerifiedFactor, enrolling: false }).some(s => s.key === 'session' && s.status === 'done'), `aal2=${String(aal2)} must not show a protected session`);
  }
}
assert.match(mfaProgressSummary({ aal2: false, hasVerifiedFactor: true, enrolling: false }), /Código: en curso/);

const [mfa, account, component, css] = await Promise.all([
  read('src/app/dashboard/seguridad/mfa/page.tsx'), read('src/app/dashboard/seguridad/cuenta/page.tsx'),
  read('src/components/dashboard/SecurityProgress.tsx'), read('src/components/dashboard/SecurityVisual.module.css'),
]);
// The MFA page derives the progress from state it already had and keeps every real step.
assert.match(mfa, /<SecurityProgress aal2=\{aal2\} hasVerifiedFactor=\{!!verifiedFactorId\} enrolling=\{!!enrollment\} \/>/);
assert.match(mfa, /!loadingState && !isLoading && !error/, 'progress is hidden while loading or on error');
for (const fragment of ['startEnrollment', 'enrollTotpFactor', 'mfaVerifyErrorMessage', "autoComplete=\"one-time-code\"", 'Verificar segundo factor', "currentLevel !== 'aal2'", 'router.replace(nextPath)']) {
  assert.ok(mfa.includes(fragment), `mfa page lost: ${fragment}`);
}
// The account page keeps its endpoints, password policy and the typed confirmation.
for (const fragment of ["'/api/account/password'", "'/api/account/deletion-request'", 'strongPasswordError(password', "confirmation !== 'ELIMINAR'", "status === 'pending_review'", 'Guardar contraseña', 'Enviar solicitud de eliminación', 'current === password']) {
  assert.ok(account.includes(fragment), `cuenta page lost: ${fragment}`);
}
assert.equal((account.match(/<form /g) ?? []).length, 2, 'both forms remain');
assert.match(account, /security\.danger/);
// Presentation layer: no data access, honors reduced motion and forced colors.
assert.doesNotMatch(component, /fetch\(|\.rpc\(|supabase|createClient/i);
assert.doesNotMatch(css, /url\(|@import/);
assert.match(css, /prefers-reduced-motion: reduce/);
assert.match(css, /forced-colors: active/);
assert.match(component, /aria-current=\{step\.status === 'current' \? 'step' : undefined\}/);
console.log('security visual invariants passed');
