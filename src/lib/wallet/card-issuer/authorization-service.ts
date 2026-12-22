import { CardIssuerError, CARD_ISSUER_CURRENCY } from './types.ts';
import type { AuthorizationDecision, CardIssuerAdapter, CardIssuerEvent, DeclineReason } from './types.ts';
import { FundsPortError } from './funding-port.ts';
import type { FundsPort } from './funding-port.ts';

/** Card the CTG side knows about (owner binding comes from CTG's own registry, never from the provider). */
export interface CardDirectoryEntry {
  ownerId: string;
  status: 'active' | 'frozen' | 'closed';
}

export interface CardDirectory {
  find(providerCardId: string): Promise<CardDirectoryEntry | null>;
}

export interface AuthorizationServiceConfig {
  /** Fail-closed master switch. Default must be false; read it from server env, never from the client. */
  enabled: boolean;
  /** How long a reserved hold lives before it can be expired. */
  holdTtlSeconds: number;
  now?: () => Date;
}

export type EventOutcome =
  | { kind: 'decision'; decision: AuthorizationDecision }
  | { kind: 'captured'; holdId: string }
  | { kind: 'released'; holdId: string }
  | { kind: 'manual_review'; reason: 'partial_capture' | 'refund' | 'unknown_hold' | 'capture_error' };

/** Deterministic hold key: one authorization = one hold; satisfies ^[a-z0-9_.:-]{8,100}$. */
export function holdRequestKey(programId: string, authorizationId: string): string {
  const key = `card.auth:${programId}:${authorizationId}`.toLowerCase();
  if (!/^[a-z0-9_.:-]{8,100}$/.test(key)) throw new CardIssuerError('AUTHORIZATION_KEY_INVALID');
  return key;
}

function decline(reason: DeclineReason): EventOutcome {
  return { kind: 'decision', decision: { approved: false, reason } };
}

/**
 * Issuer-agnostic handler. Approval requires a successful hold in the canonical ledger; there is no stand-in,
 * cache or "approve and settle later" path. Partial capture and refunds are NOT supported by migration 0188, so
 * they are routed to manual review instead of moving money.
 */
export class CardAuthorizationService {
  private readonly adapter: CardIssuerAdapter;
  private readonly funds: FundsPort;
  private readonly cards: CardDirectory;
  private readonly config: AuthorizationServiceConfig;

  constructor(adapter: CardIssuerAdapter, funds: FundsPort, cards: CardDirectory, config: AuthorizationServiceConfig) {
    this.adapter = adapter;
    this.funds = funds;
    this.cards = cards;
    this.config = config;
  }

  /** Entry point for a webhook / delegated-authorization request. */
  async handleRaw(rawBody: string, headers: Record<string, string | undefined>): Promise<EventOutcome> {
    if (!this.config.enabled) return decline('adapter_disabled');
    const event = this.adapter.verifyEvent(rawBody, headers); // throws on bad signature: caller answers 401, no money moves
    return this.handleEvent(event);
  }

  async handleEvent(event: CardIssuerEvent): Promise<EventOutcome> {
    if (!this.config.enabled) return decline('adapter_disabled');
    switch (event.type) {
      case 'authorization.requested':
        return this.authorize(event);
      case 'authorization.captured':
        return this.capture(event);
      case 'authorization.reversed':
        return this.release(event);
      case 'authorization.refunded':
        return { kind: 'manual_review', reason: 'refund' };
    }
  }

  private async authorize(event: CardIssuerEvent): Promise<EventOutcome> {
    const outcome = await this.decide(event);
    if (outcome.kind === 'decision') {
      await this.adapter.respondToAuthorization(event.authorizationId, outcome.decision);
    }
    return outcome;
  }

  private async decide(event: CardIssuerEvent): Promise<EventOutcome> {
    if (event.currency !== CARD_ISSUER_CURRENCY) return decline('currency_unsupported');
    if (event.amountCents <= BigInt(0)) return decline('invalid_amount');
    const card = await this.cards.find(event.providerCardId);
    if (!card) return decline('unknown_card');
    if (card.status !== 'active') return decline('card_not_active');
    const now = (this.config.now ?? (() => new Date()))();
    try {
      const hold = await this.funds.reserve({
        ownerId: card.ownerId,
        requestKey: holdRequestKey(event.programId, event.authorizationId),
        amountCents: event.amountCents,
        expiresAt: new Date(now.getTime() + this.config.holdTtlSeconds * 1000),
      });
      await this.funds.transition({
        ownerId: card.ownerId, holdId: hold.holdId, action: 'submit',
      }).catch((e) => { if (!(e instanceof FundsPortError) || e.code !== 'HOLD_SUBMIT_INVALID') throw e; });
      return { kind: 'decision', decision: { approved: true, holdId: hold.holdId } };
    } catch (e) {
      const code = e instanceof FundsPortError ? e.code : '';
      if (code === 'HOLD_INSUFFICIENT') return decline('insufficient_funds');
      if (code === 'HOLD_REPLAY_CONFLICT') return decline('duplicate_conflict');
      return decline('funds_authority_unavailable'); // includes HOLD_DISABLED, drift, timeouts, unknown errors
    }
  }

  private async capture(event: CardIssuerEvent): Promise<EventOutcome> {
    const found = await this.locate(event);
    if (!found) return { kind: 'manual_review', reason: 'unknown_hold' };
    // 0188 captures the whole hold only; anything else must not be forced through.
    if (event.amountCents !== found.amountCents) return { kind: 'manual_review', reason: 'partial_capture' };
    try {
      await this.funds.transition({
        ownerId: found.ownerId, holdId: found.holdId, action: 'capture',
        evidence: { provider: this.adapter.provider, program: event.programId.toLowerCase(), evidence: event.eventId.toLowerCase() },
      });
      return { kind: 'captured', holdId: found.holdId };
    } catch {
      return { kind: 'manual_review', reason: 'capture_error' };
    }
  }

  private async release(event: CardIssuerEvent): Promise<EventOutcome> {
    const found = await this.locate(event);
    if (!found) return { kind: 'manual_review', reason: 'unknown_hold' };
    try {
      await this.funds.transition({
        ownerId: found.ownerId, holdId: found.holdId, action: 'cancel',
        evidence: { provider: this.adapter.provider, program: event.programId.toLowerCase(), evidence: event.eventId.toLowerCase() },
      });
      return { kind: 'released', holdId: found.holdId };
    } catch {
      return { kind: 'manual_review', reason: 'capture_error' };
    }
  }

  /** Looks the hold up in the registry (database is authoritative; no process memory). */
  private async locate(event: CardIssuerEvent): Promise<{ ownerId: string; holdId: string; amountCents: bigint } | null> {
    const card = await this.cards.find(event.providerCardId);
    if (!card) return null;
    try {
      const hold = await this.funds.findHold({
        ownerId: card.ownerId,
        requestKey: holdRequestKey(event.programId, event.authorizationId),
      });
      return hold ? { ownerId: card.ownerId, holdId: hold.holdId, amountCents: hold.amountCents } : null;
    } catch {
      return null;
    }
  }
}
