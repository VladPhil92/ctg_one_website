/**
 * Fail-closed runtime gate for the card issuer adapter. Off unless CARD_ISSUER_ADAPTER_ENABLED is exactly
 * "true" on the server. Even when on, the database gate wallet_fund_hold_gate_v2 must also be enabled, so
 * authorizations decline with `funds_authority_unavailable` until both are deliberately turned on.
 * Nothing here selects a real provider; the simulator is the only implementation in this repository.
 */
export function isCardIssuerAdapterEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.CARD_ISSUER_ADAPTER_ENABLED === 'true';
}
