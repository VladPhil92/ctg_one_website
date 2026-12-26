import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

async function load(file) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return import(`data:text/javascript,${encodeURIComponent(outputText)}`);
}

const { clientIp } = await load('src/lib/security/client-ip.ts');
const { isCrossOriginCookieMutation } = await load('src/lib/security/request-origin.ts');

const withHeaders = (headers) => new Request('https://ctgone.com/api/x', { headers });
assert.equal(clientIp(withHeaders({ 'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '6.6.6.6' })), '1.1.1.1');
assert.equal(clientIp(withHeaders({ 'x-forwarded-for': '6.6.6.6, 2.2.2.2' })), '2.2.2.2');
assert.equal(clientIp(withHeaders({ 'x-real-ip': '6.6.6.6' })), '');

const request = (method, origin, cookie) => ({
  method,
  headers: new Headers({ host: 'ctgone.com', ...(origin === undefined ? {} : { origin }) }),
  cookies: { getAll: () => (cookie ? [{ name: cookie }] : []) },
});
const session = 'sb-abc-auth-token.0';
const blocked = (...args) => isCrossOriginCookieMutation(request(...args), 'https://ctgone.com');
assert.equal(blocked('POST', 'https://evil.example', session), true);
assert.equal(blocked('DELETE', 'https://sub.ctgone.com', 'nvet_access_token'), true);
assert.equal(blocked('PATCH', 'null', session), true);
assert.equal(blocked('POST', 'https://ctgone.com', session), false);
assert.equal(blocked('GET', 'https://evil.example', session), false);
assert.equal(blocked('POST', undefined, session), false);
assert.equal(blocked('POST', 'https://wallet.ctgone.com', undefined), false);

assert.match(readFileSync('src/proxy.ts', 'utf8'), /startsWith\('\/api\/'\) && isCrossOriginCookieMutation\(request\)/);

for (const entry of readdirSync('src', { recursive: true })) {
  const file = path.join('src', String(entry));
  if (!/\.tsx?$/.test(file) || file.endsWith(path.join('security', 'client-ip.ts'))) continue;
  assert.doesNotMatch(readFileSync(file, 'utf8'), /x-forwarded-for/i, `${file} must use clientIp()`);
}

console.log('Request hardening invariants passed.');
