# Wallet operations dashboard

The administration page /admin/finance/wallet-health displays aggregate counts for Polygon crypto sends. Access requires a verified account, administrator access, an allowed identity-review role and MFA assurance level 2. The API independently checks the same boundary.

Counts reflect open submission/confirmation and reconciliation alerts, authorized sends older than the configured threshold, and failed sends within the configured lookback. Thresholds use WALLET_OPERATIONS_AUTHORIZED_STUCK_AFTER_SECONDS and WALLET_OPERATIONS_FAILED_LOOKBACK_SECONDS, with defaults of 600 and 86400 seconds and bounds of 300–86400 seconds.

Configuration indicators show presence of the worker secret and Polygon RPC URL only. They do not probe providers or certify financial balances. Reads are independent queries and may reflect slightly different instants. No transaction details, credentials or mutation controls are returned. If a query fails, the API returns 503 and the page does not show a healthy status.

Run node scripts/test-wallet-operations-dashboard.mjs for the policy invariants.
