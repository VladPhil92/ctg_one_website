import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as crypto from 'node:crypto';
import ts from 'typescript';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const source = ts.transpile(read('src/lib/auth/recovery-proof.ts'), {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
});
const exports = {};
const env = { SUPABASE_SERVICE_ROLE_KEY: 'test-only-signing-key' };
runInNewContext(source, {
  exports, Buffer, Date, process: { env },
  require: name => name === 'node:crypto' ? crypto : name === 'server-only' ? {} : (() => { throw Error(name); })(),
});
const proof = exports.signRecovery('test-user');
assert.ok(proof);
assert.equal(exports.validRecovery(proof, 'test-user'), true);
assert.equal(exports.validRecovery(proof, 'another-user'), false);
assert.equal(exports.validRecovery(proof.slice(0, -1) + (proof.endsWith('a') ? 'b' : 'a'), 'test-user'), false);
assert.equal(exports.validRecovery('test-user.0.' + '0'.repeat(64), 'test-user'), false);
env.SUPABASE_SERVICE_ROLE_KEY = '';
assert.equal(exports.signRecovery('test-user'), null);
assert.equal(exports.validRecovery(proof, 'test-user'), false);
const recoveryVerifyRoute = read('src/app/api/account/recovery/verify/route.ts');
assert.match(recoveryVerifyRoute, /sameOrigin\(request\)/);
assert.match(recoveryVerifyRoute, /auth\.verifyOtp\(credentials\)/);
assert.match(recoveryVerifyRoute, /token_hash: input\.data\.tokenHash, type: 'recovery'/);
assert.match(recoveryVerifyRoute, /token: input\.data\.token, type: 'recovery'/);
assert.doesNotMatch(recoveryVerifyRoute, /export async function GET/);
assert.match(recoveryVerifyRoute, /signRecovery\(data\.user\.id\)/);
assert.match(read('supabase/templates/recovery.html'), /#token_hash=\{\{ \.TokenHash \}\}/);
assert.match(read('supabase/templates/recovery.html'), /\{\{ \.Token \}\}/);
assert.match(read('src/app/auth/callback/route.ts'), /exchange\.redirectType === 'recovery'/);
assert.match(read('src/lib/supabase/middleware.ts'), /email_verification_required/);
assert.match(read('supabase/migrations/20261218130000_0163_account_deletion_requests.sql'), /enable row level security/);
console.log('Account security contracts: PASS');
