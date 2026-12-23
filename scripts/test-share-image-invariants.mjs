import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execSync } from 'node:child_process';

// Next.js replaces the root openGraph when a route defines its own, so each
// route-level openGraph must carry an image.
const files = execSync("grep -rl 'openGraph' src/app --include=layout.tsx --include=page.tsx", { encoding: 'utf8' }).split('\n').filter(Boolean);
const exempt = new Set(['src/app/layout.tsx', 'src/app/valderrama-learning-center/page.tsx']);
for (const file of files) {
  if (exempt.has(file)) continue;
  const source = await readFile(new URL('../' + file, import.meta.url), 'utf8');
  for (const match of source.matchAll(/openGraph:\s*\{/g)) {
    let depth = 1, i = match.index + match[0].length;
    while (depth && i < source.length) { depth += (source[i] === '{') - (source[i] === '}'); i += 1; }
    assert.ok(/images/.test(source.slice(match.index, i)), `${file}: openGraph sin imagen`);
  }
}
const helper = await readFile(new URL('../src/lib/seo/share-image.ts', import.meta.url), 'utf8');
assert.ok(helper.includes('/images/og-image.png') && helper.includes('1200') && helper.includes('630'));
await readFile(new URL('../public/images/og-image.png', import.meta.url));
console.log('Share image invariants: OK');
