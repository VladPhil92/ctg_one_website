import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const { outputText } = ts.transpileModule(readFileSync('src/lib/security/session-policy.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const policy = await import(`data:text/javascript,${encodeURIComponent(outputText)}`);

const lifetime = { path: '/', maxAge: 34560000 };
for (const name of ['sb-abc-auth-token', 'sb-abc-auth-token.1', 'nvet_access_token', 'nvet_refresh_token']) {
  assert.equal('maxAge' in policy.sessionCookieOptions(name, lifetime), false, `${name} must end with the browser`);
  assert.equal(policy.sessionCookieOptions(name, { maxAge: 0 }).maxAge, 0, `${name} deletion must be kept`);
}
assert.equal(policy.sessionCookieOptions('sb-abc-auth-token-code-verifier', lifetime).maxAge, lifetime.maxAge);

const now = 1_000_000_000_000;
assert.equal(policy.isSessionFresh(undefined, now), false);
assert.equal(policy.isSessionFresh(String(now - policy.SESSION_IDLE_LIMIT_MS), now), true);
assert.equal(policy.isSessionFresh(String(now - policy.SESSION_IDLE_LIMIT_MS - 1), now), false);

for (const file of ['src/proxy.ts', 'src/lib/supabase/client.ts', 'src/lib/supabase/server.ts', 'src/lib/supabase/middleware.ts']) {
  assert.match(readFileSync(file, 'utf8'), /session-policy/, `${file} must apply the session policy`);
}
// Token refreshes and background requests must not count as use.
assert.match(readFileSync('src/lib/supabase/client.ts', 'utf8'), /writesSession && !signedIn\)/);
assert.match(readFileSync('src/lib/supabase/server.ts', 'utf8'), /!signedIn && cookiesToSet\.some/);
assert.match(readFileSync('src/proxy.ts', 'utf8'), /sec-fetch-user/);
assert.match(readFileSync('src/app/layout.tsx', 'utf8'), /<SessionActivity \/>/);

console.log('Session policy invariants passed.');
