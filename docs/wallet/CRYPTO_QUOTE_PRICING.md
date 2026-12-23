# Crypto top-up quote pricing

A crypto quote locks a COP value against an amount of crypto for `WALLET_CRYPTO_QUOTE_TTL_SECONDS`. The price source therefore has to be recent, and the system must say so when it is not.

## Rules (fail closed)
- The price comes from one provider (CoinGecko). `last_updated_at` from the provider is required.
- The quote stores the **provider's** timestamp in `market_fetched_at`, not the time we happened to fetch it. A cached price is re-checked against that timestamp on every use.
- A price older than `WALLET_CRYPTO_MARKET_MAX_PRICE_AGE_SECONDS`, missing a timestamp, or with a timestamp far in the future is refused with a `CRYPTO_MARKET_PRICE_*` code. The user sees a generic "price unavailable" message and no quote is created.
- The server-side price cache is `WALLET_CRYPTO_MARKET_CACHE_SECONDS` (kept short; it used to be one hour).

## Tuning notes
The two thresholds are technical safety limits, not business rules, and live in `src/lib/wallet-crypto-topups.ts`. The provider's free tier has a monthly request cap: lowering the cache raises the call rate in proportion to quote traffic.

## Still open
- A single provider with no second source or plausibility band.
- Quote arithmetic still converts with JavaScript numbers; integer base units are the planned fix.
