// The phase 03 mutuo code is an isolated candidate: it must never reach a migration or the application.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const sql = readFileSync(join(root, 'scripts/financial-wallet-mutuo-candidate.sql'), 'utf8');
assert.match(sql, /FINANCIAL_TEST_TARGET_REQUIRED/, 'refuses non-disposable targets');
assert.doesNotMatch(sql, /grant[^;]*to\s+[^;]*\b(anon|authenticated)\b/i, 'no client grants');
assert.doesNotMatch(sql, /\b(float|double precision|numeric|real)\b\s*[,()]/i, 'integer cents only');

const walk = (dir) => readdirSync(join(root, dir)).flatMap((name) => {
  const path = join(dir, name);
  return statSync(join(root, path)).isDirectory() ? walk(path) : [path];
});
for (const file of [...walk('supabase/migrations'), ...walk('src')]) {
  assert.doesNotMatch(readFileSync(join(root, file), 'utf8'), /sbx_mutuo|financial-wallet-mutuo/i, `${file} must not use the candidate`);
}
console.log('wallet mutuo candidate invariants passed');
