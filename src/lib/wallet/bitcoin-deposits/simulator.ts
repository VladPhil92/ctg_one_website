import type {
  CustodyObservation, CustodyPort, DepositRecord, DepositStore, LedgerCreditPort, ReceiveAccountPort,
} from './types.ts';

/** Confirmations after which a credited deposit is no longer watched for reorganizations. */
export const FINAL_DEPTH = 100;

/** Deterministic in-memory custodian: tests script confirmations and reorgs. No network, no money. */
export class SimulatedBitcoinCustody implements CustodyPort {
  readonly provider = 'simulator';
  readonly outputs = new Map<string, CustodyObservation>();
  listCalls = 0;

  private k(txid: string, vout: number) { return `${txid}:${vout}`; }
  /** Test control: place or replace an output as the chain currently shows it. */
  set(obs: CustodyObservation): void { this.outputs.set(this.k(obs.txid, obs.vout), { ...obs }); }
  /** Test control: the output vanishes (replaced, double-spent, reorganized out). */
  remove(txid: string, vout: number): void { this.outputs.delete(this.k(txid, vout)); }

  async listDeposits(addresses: string[]): Promise<CustodyObservation[]> {
    this.listCalls++;
    const wanted = new Set(addresses.map(a => a.toLowerCase()));
    return [...this.outputs.values()].filter(o => wanted.has(o.address.toLowerCase())).map(o => ({ ...o }));
  }
  async getDeposit(txid: string, vout: number): Promise<CustodyObservation | null> {
    const o = this.outputs.get(this.k(txid, vout));
    return o ? { ...o } : null;
  }
}

export class InMemoryReceiveAccounts implements ReceiveAccountPort {
  private readonly rows: Array<{ address: string; ownerId: string }>;
  constructor(rows: Array<{ address: string; ownerId: string }>) { this.rows = rows; }
  async activeAddresses() { return this.rows.map(r => ({ ...r })); }
}

/** Simulated ledger in satoshis. Idempotent on the key, like the real posting function must be. */
export class InMemoryLedgerCredit implements LedgerCreditPort {
  readonly balances = new Map<string, bigint>();
  readonly postings = new Map<string, { ownerId: string; amountSats: bigint; creditRef: string }>();
  failNext = false;

  async credit(input: { ownerId: string; amountSats: bigint; idempotencyKey: string }) {
    if (this.failNext) { this.failNext = false; throw new Error('ledger_unavailable'); }
    const prior = this.postings.get(input.idempotencyKey);
    if (prior) return { creditRef: prior.creditRef, idempotentReplay: true };
    const creditRef = `sim_credit_${this.postings.size + 1}`;
    this.postings.set(input.idempotencyKey, { ownerId: input.ownerId, amountSats: input.amountSats, creditRef });
    this.balances.set(input.ownerId, (this.balances.get(input.ownerId) ?? BigInt(0)) + input.amountSats);
    return { creditRef, idempotentReplay: false };
  }
}

export class InMemoryDepositStore implements DepositStore {
  readonly rows = new Map<string, DepositRecord>();
  async get(key: string) { const r = this.rows.get(key); return r ? { ...r } : null; }
  async save(record: DepositRecord, expectedVersion: number) {
    const cur = this.rows.get(record.key);
    if ((cur?.version ?? 0) !== expectedVersion) return false;
    this.rows.set(record.key, { ...record });
    return true;
  }
  async listOpen() {
    // Credited deposits stay watched until final depth so a post-credit reorg is still detected.
    return [...this.rows.values()]
      .filter(r => r.state === 'pending' || r.state === 'confirmed' || r.state === 'dropped' || (r.state === 'credited' && r.confirmations < FINAL_DEPTH))
      .map(r => ({ ...r }));
  }
}
