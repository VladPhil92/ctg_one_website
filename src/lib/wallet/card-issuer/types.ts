/**
 * Provider-neutral card issuer contract (financial plan phase 06).
 *
 * Choosing a real issuer later must only require a new implementation of `CardIssuerAdapter`; the funding
 * authority (fund holds, migration 0188) and the authorization service never import a provider SDK.
 *
 * Money is integer COP cents as `bigint`. Card numbers (PAN), CVV and PIN never appear in this contract:
 * the issuer keeps them and CTG only handles an opaque `providerCardId` plus `last4`.
 */

export const CARD_ISSUER_CURRENCY = 'COP' as const;

export type CardStatus = 'active' | 'frozen' | 'closed';

export interface CardRef {
  providerCardId: string;
  last4: string;
  status: CardStatus;
}

export interface CreateCardInput {
  ownerId: string;
  /** Idempotency key chosen by CTG; replays return the same card. */
  requestKey: string;
  programId: string;
}

export type CardIssuerEventType =
  | 'authorization.requested'
  | 'authorization.captured'
  | 'authorization.reversed'
  | 'authorization.refunded';

/** Normalized, signature-verified event. Never built from unverified input. */
export interface CardIssuerEvent {
  /** Globally unique per provider/program; stored as hold evidence to block cross-owner replays. */
  eventId: string;
  type: CardIssuerEventType;
  programId: string;
  providerCardId: string;
  authorizationId: string;
  currency: string;
  amountCents: bigint;
  occurredAt: string;
}

export interface CardIssuerAdapter {
  readonly provider: string;
  createCard(input: CreateCardInput): Promise<CardRef>;
  freezeCard(providerCardId: string, requestKey: string): Promise<CardRef>;
  unfreezeCard(providerCardId: string, requestKey: string): Promise<CardRef>;
  /** Verifies the provider signature and returns a normalized event, or throws CardIssuerError. */
  verifyEvent(rawBody: string, headers: Record<string, string | undefined>): CardIssuerEvent;
  /** Tells the provider the decision for an authorization (delegated-authorization model). */
  respondToAuthorization(authorizationId: string, decision: AuthorizationDecision): Promise<void>;
  /** Asks the provider to refund a captured amount. Ledger support is a separate, unapproved step. */
  refund(authorizationId: string, amountCents: bigint, requestKey: string): Promise<void>;
}

export type DeclineReason =
  | 'adapter_disabled'
  | 'unknown_card'
  | 'card_not_active'
  | 'currency_unsupported'
  | 'invalid_amount'
  | 'insufficient_funds'
  | 'funds_authority_unavailable'
  | 'duplicate_conflict';

export type AuthorizationDecision =
  | { approved: true; holdId: string }
  | { approved: false; reason: DeclineReason };

export class CardIssuerError extends Error {
  readonly code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.name = 'CardIssuerError';
    this.code = code;
  }
}
