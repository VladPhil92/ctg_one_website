export const EXPECTED_DATABASE_MIGRATION = '0197' as const;
export const EXPECTED_DATABASE_MIGRATION_NAME = 'admin_mfa_assurance' as const;
export const EXPECTED_DATABASE_MIGRATION_COUNT = 196 as const;
export const EXPECTED_DATABASE_MIGRATION = '0199' as const;
export const EXPECTED_DATABASE_MIGRATION_NAME = 'share_purchase_email_outbox' as const;
export const EXPECTED_DATABASE_MIGRATION_COUNT = 198 as const;

// Wallet Canary V1 depends on migrations through 0091, but it remains compatible
// with later additive global migrations. These constants express that minimum
// explicitly so wallet-specific contracts do not equate their compatibility
// floor with the repository-wide latest schema version.
export const WALLET_CANARY_MINIMUM_EXPECTED_DATABASE_MIGRATION = '0091' as const;
export const WALLET_CANARY_MINIMUM_EXPECTED_DATABASE_MIGRATION_NAME = 'wallet_canary_execution_guardrails_v1' as const;
export const WALLET_CANARY_MINIMUM_EXPECTED_DATABASE_MIGRATION_COUNT = 91 as const;




