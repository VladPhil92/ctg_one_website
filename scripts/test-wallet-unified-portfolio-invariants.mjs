import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const pagePath = path.join(root, 'src/app/dashboard/wallet/page.tsx');

if (!fs.existsSync(pagePath)) {
  throw new Error('canonical wallet dashboard page is missing');
}

const page = fs.readFileSync(pagePath, 'utf8');
const ownerRead = fs.readFileSync(path.join(root, 'src/hooks/useOwnerScopedRead.ts'), 'utf8');
const walletHook = fs.readFileSync(path.join(root, 'src/hooks/useWalletOverview.ts'), 'utf8');
const depositCard = fs.readFileSync(path.join(root, 'src/components/dashboard/WalletAccountContext.tsx'), 'utf8');
const sharedRead = [page, ownerRead, walletHook, depositCard].join('\n');
for (const fragment of ["'/api/wallet/overview'", "credentials: 'same-origin'", "cache: 'no-store'", 'parseWalletOverview', 'useOwnerScopedRead', 'result?.owner === owner', 'result.generation === generation', 'request.abort()']) {
  if (!sharedRead.includes(fragment)) throw new Error(`Wallet owner read boundary missing: ${fragment}`);
}
if (!depositCard.includes('useWalletOverview()')) throw new Error('Deposit card must share the owner-scoped read boundary.');

for (const fragment of [
  "useWalletOverview()",
  'overview.balance.availableBalanceCents',
  'overview?.blockchain?.positions',
  'overview?.activity.slice(0, 20)',
  "overview?.identity?.status === 'verified'",
  "account.chainFamily === 'evm'",
  "account.status === 'verified'",
  'account.isPrimary',
  "router.replace('/iniciar-sesion?next=/dashboard/wallet')",
  'Esta fase es de lectura',
]) {
  if (!page.includes(fragment)) {
    throw new Error(`wallet unified portfolio page missing invariant fragment: ${fragment}`);
  }
}

for (const forbidden of [
  "method: 'POST'",
  "method: 'PUT'",
  "method: 'PATCH'",
  "method: 'DELETE'",
  'sendTransaction',
  'writeContract',
  'signTransaction',
  'privateKey',
  '.insert(',
  '.update(',
  '.upsert(',
  '.delete(',
]) {
  if (sharedRead.includes(forbidden)) {
    throw new Error(`wallet unified portfolio must remain read-only: ${forbidden}`);
  }
}

if (/total(?:Portfolio|Balance|Value)|patrimonioTotal|portfolioValue/i.test(page)) {
  throw new Error('wallet unified portfolio must not invent a commingled cross-authority valuation');
}

console.log('Wallet unified portfolio/history invariants: PASS');
