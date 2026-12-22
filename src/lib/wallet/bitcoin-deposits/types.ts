/**
 * Provider-neutral Bitcoin deposit tracking contract (financial plan: BTC custody, sandbox only).
 *
 * Choosing a real custodian later must only require a new `CustodyPort` implementation. The tracker,
 * its state machine and the ledger boundary never import a provider SDK. Amounts are integer satoshis
 * as `bigint`; no floating point is used anywhere in this module.
 */

export const SATS_PER_BTC = BigInt(100_000_000);
export const MAX_BTC_SATS = BigInt(21_000_000) * SATS_PER_BTC;

/** What the custodian reports about one output paying one of our receive addresses. */
export interface CustodyObservation {
  txid: string;
  vout: number;
  address: string;
  amountSats: bigint;
  confirmations: number;
  /** Null while unconfirmed. A change of block hash for the same output is a reorganization. */
  blockHash: string | null;
}

export type DepositState =
  | 'pending'      // seen, below required confirmations
  | 'confirmed'    // at/over required confirmations, not yet credited
  | 'credited'     // posted to the ledger exactly once
  | 'dropped'      // disappeared before credit (replaced, double-spent or reorganized out)
  | 'needs_review';// anomaly; humans decide, nothing is credited automatically

export interface DepositRecord {
  key: string; // `${txid}:${vout}`
  ownerId: string;
  address: string;
  txid: string;
  vout: number;
  amountSats: bigint;
  confirmations: number;
  blockHash: string | null;
  state: DepositState;
  reviewReason?: string;
  creditRef?: string;
  version: number;
}

export interface CustodyPort {
  readonly provider: string;
  /** Outputs paying any of the given addresses, including unconfirmed. */
  listDeposits(addresses: string[]): Promise<CustodyObservation[]>;
  /** Current view of one output; null when the custodian no longer sees it. */
  getDeposit(txid: string, vout: number): Promise<CustodyObservation | null>;
}

/** Maps an on-chain address to the verified owner (active rows of wallet_bitcoin_receive_accounts). */
export interface ReceiveAccountPort {
  activeAddresses(): Promise<Array<{ address: string; ownerId: string }>>;
}

/**
 * The only door to the ledger. A production implementation must post through a service-role database
 * function that is idempotent on `idempotencyKey`. Pricing satoshis into COP is a business rule that is
 * NOT defined here: the port receives satoshis and decides (or refuses) how to represent them.
 */
export interface LedgerCreditPort {
  credit(input: { ownerId: string; amountSats: bigint; idempotencyKey: string; txid: string; vout: number }): Promise<{ creditRef: string; idempotentReplay: boolean }>;
}

export interface DepositStore {
  get(key: string): Promise<DepositRecord | null>;
  /** Insert (expectedVersion 0) or compare-and-set update. Returns false on a lost race. */
  save(record: DepositRecord, expectedVersion: number): Promise<boolean>;
  listOpen(): Promise<DepositRecord[]>;
}

export class BitcoinDepositError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = 'BitcoinDepositError';
    this.code = code;
  }
}
