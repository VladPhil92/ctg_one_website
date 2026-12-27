// Read-only readiness report for crypto top-ups. It names which configuration is missing and never carries a value:
// the booleans come from "is this variable set", so no RPC URL, key or address can leave the server through it.
export type WalletCryptoReadinessAsset = 'BTC' | 'ETH' | 'BNB' | 'USDT' | 'USDC';
export type WalletCryptoAssetReadiness = {
  asset: WalletCryptoReadinessAsset;
  /** Whether the app offers this asset to users at all (USDC needs its own address and network). */
  offered: boolean;
  /** True when on-chain validation can run. When false, claims for this asset go to the operator queue. */
  validationReady: boolean;
  missing: string[];
};
export type WalletCryptoReadiness = {
  assets: WalletCryptoAssetReadiness[];
  optional: { name: string; set: boolean; effect: string }[];
};

type Env = Record<string, string | undefined>;
const isSet = (value: string | undefined) => typeof value === 'string' && value.trim().length > 0 && value.trim() !== 'PENDING_CONFIGURATION';

const ASSETS: WalletCryptoReadinessAsset[] = ['BTC', 'ETH', 'BNB', 'USDT', 'USDC'];

export function walletCryptoReadiness(env: Env, offeredAssets: readonly string[]): WalletCryptoReadiness {
  const need = (names: string[]) => names.filter((name) => !isSet(env[name]));
  const missingFor = (asset: WalletCryptoReadinessAsset): string[] => {
    switch (asset) {
      case 'BTC': return []; // the explorer has a built-in default
      case 'ETH': return need(['WALLET_ETH_RPC_URL']);
      case 'BNB': return need(['WALLET_BSC_RPC_URL']);
      case 'USDT': return need(['WALLET_BSC_RPC_URL', 'WALLET_BSC_USDT_CONTRACT']);
      case 'USDC': {
        const base = need(['NEXT_PUBLIC_WALLET_USDC_ADDRESS', 'NEXT_PUBLIC_WALLET_USDC_NETWORK', 'WALLET_USDC_CONTRACT']);
        return isSet(env.WALLET_USDC_RPC_URL) || isSet(env.WALLET_BSC_RPC_URL) ? base : [...base, 'WALLET_USDC_RPC_URL o WALLET_BSC_RPC_URL'];
      }
    }
  };
  return {
    assets: ASSETS.map((asset) => {
      const missing = missingFor(asset);
      return { asset, offered: offeredAssets.includes(asset), validationReady: missing.length === 0, missing };
    }),
    optional: [
      { name: 'COINGECKO_API_KEY', set: isSet(env.COINGECKO_API_KEY), effect: 'Sin clave se usa el plan gratuito del proveedor de precios, con menos consultas por mes.' },
      { name: 'WALLET_BTC_EXPLORER_API', set: isSet(env.WALLET_BTC_EXPLORER_API), effect: 'Sin ella BTC se valida con el explorador público por defecto.' },
    ],
  };
}
