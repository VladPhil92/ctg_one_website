import { CardIssuerError } from './types.ts';
import type {
  AuthorizationDecision, CardIssuerAdapter, CardIssuerEvent, CardRef, CreateCardInput,
} from './types.ts';
import { signCardIssuerPayload, verifyCardIssuerSignature } from './signing.ts';
import { FundsPortError } from './funding-port.ts';
import type { FundsPort, HoldRecord, HoldResult } from './funding-port.ts';

/**
 * Deterministic in-memory issuer for tests and local demos. It makes no network calls and moves no money.
 * Wire format: JSON body with bigint amounts as decimal strings; headers `x-card-issuer-timestamp` and
 * `x-card-issuer-signature` (see signing.ts).
 */
export class SimulatedCardIssuer implements CardIssuerAdapter {
  readonly provider = 'simulator';
  readonly decisions: Array<{ authorizationId: string; decision: AuthorizationDecision }> = [];
  readonly refunds: Array<{ authorizationId: string; amountCents: bigint; requestKey: string }> = [];
  private readonly cards = new Map<string, CardRef>();
  private readonly byKey = new Map<string, string>();
  private seq = 0;

  private readonly secret: string;
  private readonly nowSeconds: () => number;

  constructor(secret: string, nowSeconds: () => number = () => Math.floor(Date.now() / 1000)) {
    this.secret = secret;
    this.nowSeconds = nowSeconds;
  }

  async createCard(input: CreateCardInput): Promise<CardRef> {
    const existing = this.byKey.get(input.requestKey);
    if (existing) return this.cards.get(existing)!;
    this.seq += 1;
    const id = `sim_card_${String(this.seq).padStart(6, '0')}`;
    const card: CardRef = { providerCardId: id, last4: String(1000 + this.seq).slice(-4), status: 'active' };
    this.cards.set(id, card);
    this.byKey.set(input.requestKey, id);
    return card;
  }

  async freezeCard(id: string): Promise<CardRef> { return this.setStatus(id, 'frozen'); }
  async unfreezeCard(id: string): Promise<CardRef> { return this.setStatus(id, 'active'); }

  private setStatus(id: string, status: CardRef['status']): CardRef {
    const card = this.cards.get(id);
    if (!card) throw new CardIssuerError('CARD_NOT_FOUND');
    if (card.status === 'closed') throw new CardIssuerError('CARD_CLOSED');
    const next = { ...card, status };
    this.cards.set(id, next);
    return next;
  }

  verifyEvent(rawBody: string, headers: Record<string, string | undefined>): CardIssuerEvent {
    verifyCardIssuerSignature({
      secret: this.secret,
      rawBody,
      timestampSeconds: Number(headers['x-card-issuer-timestamp']),
      signature: headers['x-card-issuer-signature'] ?? '',
      nowSeconds: this.nowSeconds(),
    });
    let raw: Record<string, unknown>;
    try { raw = JSON.parse(rawBody); } catch { throw new CardIssuerError('EVENT_MALFORMED'); }
    const str = (k: string) => {
      const v = raw[k];
      if (typeof v !== 'string' || !/^[A-Za-z0-9_.:-]{1,100}$/.test(v)) throw new CardIssuerError('EVENT_MALFORMED');
      return v;
    };
    const type = str('type');
    if (!['authorization.requested', 'authorization.captured', 'authorization.reversed', 'authorization.refunded'].includes(type)) {
      throw new CardIssuerError('EVENT_MALFORMED');
    }
    const amount = raw.amountCents;
    if (typeof amount !== 'string' || !/^[0-9]{1,15}$/.test(amount)) throw new CardIssuerError('EVENT_MALFORMED');
    return {
      eventId: str('eventId'), type: type as CardIssuerEvent['type'], programId: str('programId'),
      providerCardId: str('providerCardId'), authorizationId: str('authorizationId'), currency: str('currency'),
      amountCents: BigInt(amount), occurredAt: str('occurredAt'),
    };
  }

  async respondToAuthorization(authorizationId: string, decision: AuthorizationDecision): Promise<void> {
    this.decisions.push({ authorizationId, decision });
  }

  async refund(authorizationId: string, amountCents: bigint, requestKey: string): Promise<void> {
    this.refunds.push({ authorizationId, amountCents, requestKey });
  }

  /** Test helper: builds a correctly signed webhook as the simulated issuer would send it. */
  buildSignedEvent(event: CardIssuerEvent): { rawBody: string; headers: Record<string, string> } {
    const rawBody = JSON.stringify({ ...event, amountCents: event.amountCents.toString() });
    const ts = this.nowSeconds();
    return {
      rawBody,
      headers: { 'x-card-issuer-timestamp': String(ts), 'x-card-issuer-signature': signCardIssuerPayload(this.secret, ts, rawBody) },
    };
  }
}

/**
 * In-memory stand-in for migration 0188 used by tests: same state machine and error codes, integer balances,
 * hold/capture/cancel accounting, idempotent replay and a gate. It is NOT a funding authority.
 */
export class InMemoryFundsPort implements FundsPort {
  gateEnabled = true;
  failNext: string | null = null;
  readonly holds = new Map<string, HoldRecord & { ownerId: string; requestKey: string; evidence: Set<string> }>();
  private seq = 0;
  readonly available: Map<string, bigint>;
  readonly pending = new Map<string, bigint>();
  readonly clearing = { total: BigInt(0) };

  constructor(available: Map<string, bigint>) {
    this.available = available;
  }

  async findHold(i: { ownerId: string; requestKey: string }): Promise<HoldRecord | null> {
    const h = [...this.holds.values()].find((x) => x.ownerId === i.ownerId && x.requestKey === i.requestKey);
    return h ? { holdId: h.holdId, state: h.state, idempotentReplay: true, amountCents: h.amountCents } : null;
  }

  async reserve(i: { ownerId: string; requestKey: string; amountCents: bigint; expiresAt: Date }): Promise<HoldResult> {
    this.maybeFail();
    const existing = await this.findHold(i);
    if (existing) {
      if (existing.amountCents !== i.amountCents) throw new FundsPortError('HOLD_REPLAY_CONFLICT');
      return { holdId: existing.holdId, state: existing.state, idempotentReplay: true };
    }
    if (!this.gateEnabled) throw new FundsPortError('HOLD_DISABLED');
    const bal = this.available.get(i.ownerId) ?? BigInt(0);
    if (bal < i.amountCents) throw new FundsPortError('HOLD_INSUFFICIENT');
    this.available.set(i.ownerId, bal - i.amountCents);
    this.pending.set(i.ownerId, (this.pending.get(i.ownerId) ?? BigInt(0)) + i.amountCents);
    this.seq += 1;
    const holdId = `hold-${this.seq}`;
    this.holds.set(holdId, { holdId, ownerId: i.ownerId, requestKey: i.requestKey, amountCents: i.amountCents, state: 'reserved', idempotentReplay: false, evidence: new Set() });
    return { holdId, state: 'reserved', idempotentReplay: false };
  }

  async transition(i: { ownerId: string; holdId: string; action: 'submit' | 'capture' | 'cancel' | 'expire'; evidence?: { provider: string; program: string; evidence: string } }): Promise<HoldResult> {
    this.maybeFail();
    const h = this.holds.get(i.holdId);
    if (!h || h.ownerId !== i.ownerId) throw new FundsPortError('HOLD_NOT_FOUND');
    const evKey = i.evidence ? `${i.evidence.provider}/${i.evidence.program}/${i.evidence.evidence}` : null;
    if (evKey && h.evidence.has(evKey)) return { holdId: h.holdId, state: h.state, idempotentReplay: true };
    if (h.state !== 'reserved' && h.state !== 'submitted') throw new FundsPortError('HOLD_TERMINAL');
    if (i.action === 'submit') {
      if (h.state !== 'reserved') throw new FundsPortError('HOLD_SUBMIT_INVALID');
      h.state = 'submitted';
    } else if (i.action === 'capture') {
      if (h.state !== 'submitted' || !i.evidence) throw new FundsPortError('HOLD_CAPTURE_INVALID');
      this.pending.set(h.ownerId, (this.pending.get(h.ownerId) ?? BigInt(0)) - h.amountCents);
      this.clearing.total += h.amountCents;
      h.state = 'captured';
    } else {
      this.pending.set(h.ownerId, (this.pending.get(h.ownerId) ?? BigInt(0)) - h.amountCents);
      this.available.set(h.ownerId, (this.available.get(h.ownerId) ?? BigInt(0)) + h.amountCents);
      h.state = i.action === 'cancel' ? 'cancelled' : 'expired';
    }
    if (evKey) h.evidence.add(evKey);
    return { holdId: h.holdId, state: h.state, idempotentReplay: false };
  }

  private maybeFail(): void {
    if (this.failNext) { const c = this.failNext; this.failNext = null; throw new FundsPortError(c); }
  }
}
