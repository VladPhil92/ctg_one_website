# Crypto top-up amounts: integer arithmetic

No JavaScript floating-point value takes part in an amount that can credit money. The helpers live in `src/lib/wallet-crypto-amounts.ts`.

- **COP input** becomes integer cents from its decimal text; more than two decimals, exponents and negatives are refused (never silently rounded).
- **Provider prices** are normalised to the 12 decimals of `wallet_crypto_quotes.price_*`; the text stored in the quote is the value the amount was computed from.
- **Quoted crypto amount** is `ceil(cents × 10^decimals / (100 × price))` in `BigInt`, then sent to PostgreSQL as decimal text. It rounds up, so the buyer never pays less than the value credited; the difference is below one base unit.
- **On-chain comparison** uses exact base units (satoshis, wei, token units) against the claim's expected amount, with no tolerance. This matches the database check in `confirm_wallet_crypto_topup_server`, which also compares exactly; the previous 1e-9 relative epsilon in JavaScript could accept a shortfall the database would then refuse.
- **Received amounts** are exact decimal text end to end.
- A stored expected amount that cannot be rendered exactly is sent to `manual_review` rather than retried.

Display fields (`amountCop`, `amountUsd`) are numbers for the UI only and never feed a credit.
