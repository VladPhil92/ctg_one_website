export const EXPECTED_DATABASE_MIGRATION = '0208' as const;
export const EXPECTED_DATABASE_MIGRATION_NAME = 'withdrawal_review_hardening' as const;
export const EXPECTED_DATABASE_MIGRATION_NAME = 'vantage_provider_tracking' as const;
export const EXPECTED_DATABASE_MIGRATION_COUNT = 207 as const;

// Wallet Canary V1 depends on migrations through 0091, but it remains compatible
// with later additive global migrations. These constants express that minimum
// explicitly so wallet-specific contracts do not equate their compatibility
// floor with the repository-wide latest schema version.
export const WALLET_CANARY_MINIMUM_EXPECTED_DATABASE_MIGRATION = '0091' as const;
export const WALLET_CANARY_MINIMUM_EXPECTED_DATABASE_MIGRATION_NAME = 'wallet_canary_execution_guardrails_v1' as const;
export const WALLET_CANARY_MINIMUM_EXPECTED_DATABASE_MIGRATION_COUNT = 91 as const;




