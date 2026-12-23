// Price-freshness gate for crypto top-up quotes. Pure so it can be tested
// without the network. A quote locks a COP value against a crypto amount, so a
// price older than the limit (or with no provider timestamp at all) is refused
// instead of being stamped with the time we happened to fetch it.

export type PriceFreshness =
  | { ok: true; priceUpdatedAt: string; ageSeconds: number }
  | { ok: false; code: 'CRYPTO_MARKET_PRICE_TIMESTAMP_MISSING' | 'CRYPTO_MARKET_PRICE_STALE' | 'CRYPTO_MARKET_PRICE_TIMESTAMP_INVALID' };

// Provider clocks and ours can differ a little; anything further ahead is invalid.
const FUTURE_SKEW_SECONDS = 60;

export function assessPriceFreshness(
  providerLastUpdatedAtSeconds: unknown,
  nowMs: number,
  maxAgeSeconds: number,
): PriceFreshness {
  if (providerLastUpdatedAtSeconds === undefined || providerLastUpdatedAtSeconds === null) {
    return { ok: false, code: 'CRYPTO_MARKET_PRICE_TIMESTAMP_MISSING' };
  }
  if (
    typeof providerLastUpdatedAtSeconds !== 'number'
    || !Number.isSafeInteger(providerLastUpdatedAtSeconds)
    || providerLastUpdatedAtSeconds <= 0
  ) {
    return { ok: false, code: 'CRYPTO_MARKET_PRICE_TIMESTAMP_INVALID' };
  }
  const ageSeconds = Math.floor(nowMs / 1000) - providerLastUpdatedAtSeconds;
  if (ageSeconds < -FUTURE_SKEW_SECONDS) return { ok: false, code: 'CRYPTO_MARKET_PRICE_TIMESTAMP_INVALID' };
  if (ageSeconds > maxAgeSeconds) return { ok: false, code: 'CRYPTO_MARKET_PRICE_STALE' };
  return {
    ok: true,
    priceUpdatedAt: new Date(providerLastUpdatedAtSeconds * 1000).toISOString(),
    ageSeconds: Math.max(ageSeconds, 0),
  };
}
