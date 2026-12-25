// A duplicate key in package.json is silently resolved by JSON.parse (the last one wins), so every command
// that only the earlier copy listed stops running without any error. This has already hidden tests in CI.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';

const text = await readFile(new URL('../package.json', import.meta.url), 'utf8');

const duplicates = [];
JSON.parse(text); // must at least be valid JSON
// JSON.parse cannot report duplicates, so scan each object's keys at its own nesting depth.
{
  const stack = [];
  let i = 0;
  const n = text.length;
  const readString = () => {
    let j = i + 1;
    while (text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
    const value = text.slice(i + 1, j);
    i = j + 1;
    return value;
  };
  while (i < n) {
    const ch = text[i];
    if (ch === '{') { stack.push({ keys: new Set(), expectKey: true }); i++; }
    else if (ch === '[') { stack.push({ array: true }); i++; }
    else if (ch === '}' || ch === ']') { stack.pop(); i++; }
    else if (ch === ',') { const top = stack.at(-1); if (top && !top.array) top.expectKey = true; i++; }
    else if (ch === '"') {
      const top = stack.at(-1);
      const value = readString();
      if (top && !top.array && top.expectKey) {
        if (top.keys.has(value)) duplicates.push(value);
        top.keys.add(value);
        top.expectKey = false;
      }
    } else i++;
  }
}
assert.deepEqual(duplicates, [], `package.json has duplicate keys (the last one silently wins): ${duplicates.join(', ')}`);

const pkg = JSON.parse(text);
const commands = pkg.scripts.pretest.split(' && ');
assert.equal(new Set(commands).size, commands.length, 'pretest lists the same command twice');

// Every test the pretest chain names must exist, so a rename cannot silently shorten the chain.
for (const command of commands) {
  const match = /^node (scripts\/[\w./-]+\.mjs)$/.exec(command);
  if (match) await access(new URL(`../${match[1]}`, import.meta.url)).catch(() => assert.fail(`pretest references a missing file: ${match[1]}`));
}
// A node_modules entry (even a symlink, which `node_modules/` in .gitignore does not match) must never be tracked:
// it was committed once by accident from a temporary worktree and broke every checkout that merged it.
const tracked = execFileSync('git', ['ls-files', '--', 'node_modules'], { encoding: 'utf8' }).trim();
assert.equal(tracked, '', `node_modules must not be tracked by git: ${tracked}`);
console.log('package.json integrity passed');
