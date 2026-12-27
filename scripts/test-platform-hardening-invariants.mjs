import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

async function load(file) {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return import(`data:text/javascript,${encodeURIComponent(outputText)}`);
}

const { asKycUpload } = await load('src/lib/kyc/upload-file.ts');
assert.equal(asKycUpload(new File(['x'], 'a.HEIC', { type: '' })).type, 'image/heic');
assert.equal(asKycUpload(new File(['x'], 'a.jpg', { type: 'image/jpeg' })).type, 'image/jpeg');
assert.equal(asKycUpload(new File(['x'], 'a.html', { type: 'text/html' })), null);

const { overLimit } = await load('src/lib/security/memory-rate-limit.ts');
assert.equal([1, 2, 3].map(() => overLimit('k', 2, 1000, 0)).join(), 'false,false,true');
assert.equal(overLimit('k', 2, 1000, 1000), false);

for (const route of ['login', 'forgot-password']) {
  assert.match(readFileSync(`src/app/api/nvetcareapp/auth/${route}/route.ts`, 'utf8'), /overLimit\(/);
}
assert.match(readFileSync('next.config.js', 'utf8'), /poweredByHeader: false/);
assert.match(readFileSync('public/.well-known/security.txt', 'utf8'), /^Contact: mailto:/);
console.log('Platform hardening invariants passed.');
