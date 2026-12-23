import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const [guide, component, dashboard] = await Promise.all([
  read('src/lib/account/account-guide.ts'),
  read('src/components/dashboard/AccountGuide.tsx'),
  read('src/components/dashboard/InvestorDashboard.tsx'),
]);

assert.match(dashboard, /buildAccountGuide\(/, 'Dashboard must derive the account guide from real account state.');
assert.match(dashboard, /<AccountGuide guide=/, 'Dashboard must render the account guide.');
assert.match(dashboard, /<AccountNextAction/, 'The existing next-best-action card must remain.');
assert.match(guide, /optional: true/, 'Investing must stay optional.');
assert.match(guide, /filter\(step => !step\.optional\)/, 'Optional steps must not count toward progress.');
assert.match(guide, /'unknown'/, 'Failed reads must be reported as unknown, never assumed.');
assert.match(component, /role="progressbar"/, 'Progress must be exposed accessibly.');
assert.match(component, /aria-current/, 'The current step must be exposed to assistive technology.');
assert.match(component, /sr-only/, 'Step status must not rely on color alone.');
assert.doesNotMatch(component + guide, /rentabilidad|garantiz|retorno|ganancia/i, 'No profitability promises in the account guide.');
assert.doesNotMatch(component, /animate-|transition/, 'The guide adds no motion.');
console.log('account guide invariants passed');
