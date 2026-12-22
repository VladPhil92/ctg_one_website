import { BitcoinDepositError, MAX_BTC_SATS } from './types.ts';
import type {
  CustodyObservation, CustodyPort, DepositRecord, DepositStore, LedgerCreditPort, ReceiveAccountPort,
} from './types.ts';
import type { BitcoinDepositPolicy } from './config.ts';

const TXID_RE = /^[0-9a-f]{64}$/;

export function depositKey(txid: string, vout: number): string { return `${txid}:${vout}`; }
export function creditIdempotencyKey(key: string): string { return `btc.deposit:${key}`; }

export interface PollSummary {
  enabled: boolean;
  seen: number;
  credited: number;
  dropped: number;
  needsReview: number;
  unattributed: number;
}

/**
 * Watches custody observations and drives each output through
 * pending -> confirmed -> credited, handling reorganizations. Rules:
 *  - disabled => does nothing, not even a custody call;
 *  - only addresses of active receive accounts are attributed; anything else is counted and ignored;
 *  - credit happens once per txid:vout (idempotency key + compare-and-set state) and only at/over the
 *    confirmation floor with a non-null block hash;
 *  - a reorg or disappearance BEFORE credit moves back/to dropped; AFTER credit it is never reversed
 *    automatically: the record goes to needs_review (append-only facts, humans decide);
 *  - contradictory data (amount/address change, bad txid, impossible amount, below minimum) => needs_review.
 */
export class BitcoinDepositTracker {
  private readonly custody: CustodyPort;
  private readonly accounts: ReceiveAccountPort;
  private readonly ledger: LedgerCreditPort;
  private readonly store: DepositStore;
  private readonly policy: BitcoinDepositPolicy;
  private readonly enabled: boolean;
  private readonly justCredited = new Set<string>();

  constructor(
    custody: CustodyPort, accounts: ReceiveAccountPort, ledger: LedgerCreditPort, store: DepositStore,
    options: BitcoinDepositPolicy & { enabled: boolean },
  ) {
    this.custody = custody; this.accounts = accounts; this.ledger = ledger; this.store = store;
    this.policy = { minConfirmations: options.minConfirmations, minAmountSats: options.minAmountSats };
    this.enabled = options.enabled;
  }

  async poll(): Promise<PollSummary> {
    const summary: PollSummary = { enabled: this.enabled, seen: 0, credited: 0, dropped: 0, needsReview: 0, unattributed: 0 };
    if (!this.enabled) return summary;

    const owners = new Map<string, string>();
    for (const a of await this.accounts.activeAddresses()) owners.set(a.address.toLowerCase(), a.ownerId);

    const observed = new Set<string>();
    if (owners.size > 0) {
      for (const obs of await this.custody.listDeposits([...owners.keys()])) {
        const ownerId = owners.get(obs.address.toLowerCase());
        if (!ownerId) { summary.unattributed++; continue; }
        observed.add(depositKey(obs.txid, obs.vout));
        summary.seen++;
        this.tally(summary, await this.apply(obs, ownerId));
      }
    }
    // Tracked outputs the custodian did not list: confirm individually before treating as gone.
    for (const rec of await this.store.listOpen()) {
      if (observed.has(rec.key)) continue;
      const current = await this.custody.getDeposit(rec.txid, rec.vout);
      this.tally(summary, current ? await this.apply(current, rec.ownerId) : await this.markGone(rec));
    }
    return summary;
  }

  private tally(s: PollSummary, r: DepositRecord | null): void {
    if (!r) return;
    if (this.justCredited.delete(r.key)) s.credited++;
    if (r.state === 'dropped') s.dropped++;
    if (r.state === 'needs_review') s.needsReview++;
  }

  /** Apply one observation. Safe to call repeatedly and concurrently; lost races are retried from the store. */
  async apply(obs: CustodyObservation, ownerId: string): Promise<DepositRecord | null> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const result = await this.applyOnce(obs, ownerId);
      if (result !== 'retry') return result;
    }
    throw new BitcoinDepositError('CONCURRENT_UPDATE_EXHAUSTED');
  }

  private async applyOnce(obs: CustodyObservation, ownerId: string): Promise<DepositRecord | 'retry'> {
    const key = depositKey(obs.txid, obs.vout);
    const existing = await this.store.get(key);
    const base = existing ?? this.fresh(obs, ownerId, key);
    const anomaly = this.anomaly(obs, existing);

    let next: DepositRecord = { ...base, confirmations: obs.confirmations, blockHash: obs.blockHash, version: base.version };
    // A record under review is frozen until a human resolves it. A dropped (never credited) output may reappear.
    if (existing?.state === 'needs_review') return existing;
    if (anomaly) {
      if (existing?.state === 'credited') next = { ...existing, state: 'needs_review', reviewReason: anomaly };
      else next = { ...next, state: 'needs_review', reviewReason: anomaly };
      return this.persist(next, existing);
    }
    if (existing?.state === 'credited') {
      // Post-credit reorg: block hash changed or confirmations fell under the floor.
      const reorged = obs.blockHash !== existing.blockHash || obs.confirmations < this.policy.minConfirmations;
      if (reorged) return this.persist({ ...existing, state: 'needs_review', reviewReason: 'reorg_after_credit', confirmations: obs.confirmations }, existing);
      return existing;
    }
    const mature = obs.blockHash !== null && obs.confirmations >= this.policy.minConfirmations;
    next.state = mature ? 'confirmed' : 'pending';
    if (!mature) return this.persist(next, existing);

    const saved = await this.persist(next, existing);
    if (saved === 'retry') return 'retry';
    return this.credit(saved);
  }

  private async credit(rec: DepositRecord): Promise<DepositRecord | 'retry'> {
    const res = await this.ledger.credit({
      ownerId: rec.ownerId, amountSats: rec.amountSats, idempotencyKey: creditIdempotencyKey(rec.key), txid: rec.txid, vout: rec.vout,
    });
    const done = await this.persist({ ...rec, state: 'credited', creditRef: res.creditRef }, rec);
    if (done !== 'retry') this.justCredited.add(done.key);
    return done;
  }

  private async markGone(rec: DepositRecord): Promise<DepositRecord | null> {
    const next: DepositRecord = rec.state === 'credited'
      ? { ...rec, state: 'needs_review', reviewReason: 'vanished_after_credit' }
      : rec.state === 'needs_review' ? rec : { ...rec, state: 'dropped', confirmations: 0, blockHash: null };
    if (next === rec) return rec;
    const r = await this.persist(next, rec);
    return r === 'retry' ? null : r;
  }

  private async persist(next: DepositRecord, previous: DepositRecord | null): Promise<DepositRecord | 'retry'> {
    const expected = previous?.version ?? 0;
    const row = { ...next, version: expected + 1 };
    return (await this.store.save(row, expected)) ? row : 'retry';
  }

  private fresh(obs: CustodyObservation, ownerId: string, key: string): DepositRecord {
    return {
      key, ownerId, address: obs.address.toLowerCase(), txid: obs.txid, vout: obs.vout, amountSats: obs.amountSats,
      confirmations: obs.confirmations, blockHash: obs.blockHash, state: 'pending', version: 0,
    };
  }

  private anomaly(obs: CustodyObservation, existing: DepositRecord | null): string | null {
    if (!TXID_RE.test(obs.txid) || !Number.isInteger(obs.vout) || obs.vout < 0) return 'malformed_output';
    if (obs.amountSats <= BigInt(0) || obs.amountSats > MAX_BTC_SATS) return 'impossible_amount';
    if (!Number.isInteger(obs.confirmations) || obs.confirmations < 0) return 'malformed_confirmations';
    if (obs.confirmations > 0 && obs.blockHash === null) return 'confirmed_without_block';
    if (obs.amountSats < this.policy.minAmountSats) return 'below_minimum_amount';
    if (existing && (existing.amountSats !== obs.amountSats || existing.address !== obs.address.toLowerCase())) return 'output_changed';
    return null;
  }
}
