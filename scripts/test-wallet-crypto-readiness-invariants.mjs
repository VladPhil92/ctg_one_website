import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const js = ts.transpile(await read('src/lib/wallet-crypto-readiness.ts'), { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { walletCryptoReadiness } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const byAsset = (report) => Object.fromEntries(report.assets.map((item) => [item.asset, item]));

// Nothing configured: BTC works with its built-in explorer, every EVM asset needs its RPC (and token contract).
{
  const r = byAsset(walletCryptoReadiness({}, ['BTC', 'ETH', 'BNB', 'USDT']));
  assert.equal(r.BTC.validationReady, true);
  assert.deepEqual(r.ETH.missing, ['WALLET_ETH_RPC_URL']);
  assert.deepEqual(r.BNB.missing, ['WALLET_BSC_RPC_URL']);
  assert.deepEqual(r.USDT.missing, ['WALLET_BSC_RPC_URL', 'WALLET_BSC_USDT_CONTRACT']);
  assert.equal(r.USDC.offered, false, 'USDC is not offered unless the app offers it');
  assert.ok(r.USDC.missing.includes('WALLET_USDC_CONTRACT'));
}
// Fully configured.
{
  const env = { WALLET_ETH_RPC_URL: 'x', WALLET_BSC_RPC_URL: 'x', WALLET_BSC_USDT_CONTRACT: 'x', NEXT_PUBLIC_WALLET_USDC_ADDRESS: 'x', NEXT_PUBLIC_WALLET_USDC_NETWORK: 'x', WALLET_USDC_CONTRACT: 'x' };
  const r = walletCryptoReadiness(env, ['BTC', 'ETH', 'BNB', 'USDT', 'USDC']);
  assert.ok(r.assets.every((item) => item.validationReady && item.offered && item.missing.length === 0));
}
// USDC can borrow the BSC RPC; blank and placeholder values count as missing.
{
  const base = { NEXT_PUBLIC_WALLET_USDC_ADDRESS: 'a', NEXT_PUBLIC_WALLET_USDC_NETWORK: 'n', WALLET_USDC_CONTRACT: 'c' };
  assert.equal(byAsset(walletCryptoReadiness({ ...base, WALLET_BSC_RPC_URL: 'u' }, ['USDC'])).USDC.validationReady, true);
  assert.equal(byAsset(walletCryptoReadiness({ ...base, WALLET_USDC_RPC_URL: 'u' }, ['USDC'])).USDC.validationReady, true);
  assert.equal(byAsset(walletCryptoReadiness(base, ['USDC'])).USDC.validationReady, false);
  assert.deepEqual(byAsset(walletCryptoReadiness({ WALLET_ETH_RPC_URL: '   ' }, [])).ETH.missing, ['WALLET_ETH_RPC_URL']);
  assert.deepEqual(byAsset(walletCryptoReadiness({ WALLET_ETH_RPC_URL: 'PENDING_CONFIGURATION' }, [])).ETH.missing, ['WALLET_ETH_RPC_URL']);
}
// The report names variables and never carries a value.
{
  const secrets = ['https://rpc.example/very-secret-key-123', 'cg-super-secret-key', '0xdeadbeefcafe'];
  const report = walletCryptoReadiness({ WALLET_ETH_RPC_URL: secrets[0], COINGECKO_API_KEY: secrets[1], WALLET_BSC_USDT_CONTRACT: secrets[2] }, ['ETH']);
  const text = JSON.stringify(report);
  for (const secret of secrets) assert.ok(!text.includes(secret), 'the readiness report must not echo configuration values');
  assert.equal(report.optional.find((item) => item.name === 'COINGECKO_API_KEY').set, true);
}
// Wiring: it rides on the existing SUPER_ADMIN route (no new endpoint) and shows on the existing admin screen.
const [route, page] = await Promise.all([read('src/app/api/admin/wallet/crypto-topups/route.ts'), read('src/app/admin/finance/crypto-topups/page.tsx')]);
assert.match(route, /walletCryptoReadiness\(process\.env, WALLET_CRYPTO_DESTINATIONS\.map/);
assert.match(route, /const auth = await authorize\(request, false\);[\s\S]*readiness/, 'readiness is returned only after the SUPER_ADMIN check');
assert.match(page, /setReadiness\(body\.readiness \?\? null\)/);
assert.match(page, /Validación automática en cadena/);
console.log('wallet crypto readiness invariants passed');
