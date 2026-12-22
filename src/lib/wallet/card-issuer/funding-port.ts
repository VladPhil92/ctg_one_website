/**
 * Single funding authority port. The production implementation must call the service-role-only functions of
 * migration 0188 (`reserve_wallet_funds_server`, `transition_wallet_fund_hold_server`); it must never read the
 * wallet cache to approve a spend. Any error => the authorization is declined (fail closed).
 */
export interface HoldResult {
  holdId: string;
  state: 'reserved' | 'submitted' | 'captured' | 'cancelled' | 'expired';
  idempotentReplay: boolean;
}

export interface HoldEvidence {
  provider: string;
  program: string;
  evidence: string;
}

export interface HoldRecord extends HoldResult {
  amountCents: bigint;
}

export interface FundsPort {
  /** Read-only lookup in wallet_fund_holds_v2 (service_role has SELECT). Null when no hold exists. */
  findHold(input: { ownerId: string; requestKey: string }): Promise<HoldRecord | null>;
  reserve(input: { ownerId: string; requestKey: string; amountCents: bigint; expiresAt: Date }): Promise<HoldResult>;
  transition(input: {
    ownerId: string;
    holdId: string;
    action: 'submit' | 'capture' | 'cancel' | 'expire';
    evidence?: HoldEvidence;
  }): Promise<HoldResult>;
}

export class FundsPortError extends Error {
  /** Stable database code, e.g. HOLD_INSUFFICIENT, HOLD_DISABLED, HOLD_REPLAY_CONFLICT. */
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = 'FundsPortError';
    this.code = code;
  }
}
