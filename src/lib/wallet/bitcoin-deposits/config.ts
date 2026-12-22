/**
 * Fail-closed runtime gate. Off unless BITCOIN_DEPOSIT_TRACKING_ENABLED is exactly "true". It is independent of,
 * and requires in addition to, WALLET_BITCOIN_RECEIVE_ENABLED for addresses to exist at all. No real custodian
 * is selected by this repository; only the simulator exists.
 */
export function isBitcoinDepositTrackingEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.BITCOIN_DEPOSIT_TRACKING_ENABLED === 'true';
}

export interface BitcoinDepositPolicy {
  /** Confirmations required before a deposit may be credited. Never below the floor. */
  minConfirmations: number;
  /** Outputs below this are recorded for review, not credited. */
  minAmountSats: bigint;
}

export const MIN_CONFIRMATIONS_FLOOR = 3;
export const DEFAULT_MIN_CONFIRMATIONS = 6;
export const DEFAULT_MIN_AMOUNT_SATS = BigInt(10_000);

/** Invalid or too-low values fall back to the safe default rather than weakening the policy. */
export function readBitcoinDepositPolicy(env: Record<string, string | undefined> = process.env): BitcoinDepositPolicy {
  const raw = env.BITCOIN_DEPOSIT_MIN_CONFIRMATIONS;
  const parsed = raw && /^[0-9]{1,3}$/.test(raw) ? Number(raw) : DEFAULT_MIN_CONFIRMATIONS;
  const minConfirmations = parsed >= MIN_CONFIRMATIONS_FLOOR ? parsed : DEFAULT_MIN_CONFIRMATIONS;
  const rawMin = env.BITCOIN_DEPOSIT_MIN_AMOUNT_SATS;
  const minAmountSats = rawMin && /^[1-9][0-9]{0,15}$/.test(rawMin) ? BigInt(rawMin) : DEFAULT_MIN_AMOUNT_SATS;
  return { minConfirmations, minAmountSats };
}
