# Bitcoin deposit tracking (sandbox only)

Status: **simulator only, off by default, no custodian selected, no real money, no migration.** Code: `src/lib/wallet/bitcoin-deposits/`.
Builds on migration 0182 (receive addresses, `WALLET_BITCOIN_RECEIVE_ENABLED`). It does not change the public maturity in `src/data/technology-proof.ts`.

## Shape

- `CustodyPort`: the only thing a custodian must implement (`listDeposits`, `getDeposit`). Choosing a custodian = one new adapter.
- `ReceiveAccountPort`: active, independently verified addresses from `wallet_bitcoin_receive_accounts`. Other addresses are ignored.
- `LedgerCreditPort`: the only door to the ledger, idempotent on `btc.deposit:<txid>:<vout>`. Receives satoshis (bigint).
- `DepositStore`: compare-and-set persistence. Only an in-memory store exists; a database table needs a reviewed migration (not applied).
- `BitcoinDepositTracker.poll()`: state machine `pending -> confirmed -> credited`, plus `dropped` and `needs_review`.
- Gate: `BITCOIN_DEPOSIT_TRACKING_ENABLED=true` (default off; disabled makes no custody call). `BITCOIN_DEPOSIT_MIN_CONFIRMATIONS`
  (default 6, floor 3, lower values are ignored) and `BITCOIN_DEPOSIT_MIN_AMOUNT_SATS` (default 10000).

## Reorganizations

- Before credit: a changed block hash or fewer confirmations just keeps it pending; disappearance marks `dropped`, and it can return.
- After credit: never reversed automatically. A changed block hash, confirmations under the floor or disappearance moves it to
  `needs_review` (frozen) for a human. Credited deposits are watched until 100 confirmations.
- Contradictory data (amount/address change, malformed txid, impossible amount, below minimum, confirmed without block) => `needs_review`.

## Not built (needs decisions, fail closed)

- **Satoshi to COP.** Saldo CTG is COP. Any exchange rate, source, spread, timing or a separate BTC balance is a business and legal
  decision; the ledger port receives satoshis and a real implementation must not invent a conversion.
- Persistence table and migration, scheduled poller/route, admin review UI, reversal workflow for `needs_review`, custodian adapter,
  fee/dust and RBF policy, multi-output and consolidation handling, withdrawals.

## Points for legal counsel (not legal advice)

1. **Virtual assets (Colombia).** Whether receiving, holding or crediting BTC for users makes CTG a virtual asset service provider or
   needs a licensed custodian/partner; current Superfinanciera and DIAN positions and any pending regulation.
2. **SARLAFT / AML.** Who does transaction monitoring, travel rule, sanctions/wallet screening (source of funds), thresholds, suspicious
   activity reports, retention. Confirmation depth and minimum amount here are technical choices, not compliance controls.
3. **Custody and title.** Who legally holds keys and the coins, segregation from CTG funds, insolvency treatment, and whether the
   CTG ledger credit may be presented as a deposit.
4. **Conversion and pricing.** Disclosure of rate and risk, volatility between deposit and credit, who bears it.
5. **Tax.** Treatment of the credit/conversion for users and for CTG; invoicing and withholding.
6. **Errors and reorgs.** Terms for deposits that reorganize after credit, wrong-network or below-minimum sends and unrecoverable funds.
