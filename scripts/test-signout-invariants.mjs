import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');
const source = await read('src/lib/auth/signout-cookies.ts');
const js = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 });
const { isProjectAuthCookie } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
for (const name of ['sb-demo-auth-token', 'sb-demo-auth-token.0', 'sb-demo-auth-token.12', 'sb-demo-auth-token-code-verifier']) {
  assert.equal(isProjectAuthCookie(name, 'demo'), true);
}
for (const name of ['sb-other-auth-token', 'sb-demo-auth-token-other', 'sb-demo-auth-token.abc', 'unrelated']) {
  assert.equal(isProjectAuthCookie(name, 'demo'), false);
}
const route = await read('src/app/api/auth/signout/route.ts');
const context = await read('src/contexts/AuthContext.tsx');
assert.match(route, /sameOrigin\(request\)/);
assert.match(route, /signOut\(\{ scope: 'local' \}\)/);
assert.match(route, /maxAge: 0/);
assert.match(context, /window\.location\.replace\('\/iniciar-sesion\?closed=1'\)/);
assert.match(context, /setSignOutError\(true\)/);
assert.match(context, /addEventListener\('storage', onOtherTabSignOut\)/);
assert.match(context, /localStorage\.setItem\(SIGNOUT_STORAGE_EVENT/);
console.log('Browser sign-out invariants: PASS');
