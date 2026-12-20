export type RewardsReadState = 'loading' | 'ready' | 'error';

export type RewardsLedgerEntry = {
  id: string;
  entry_type: 'earn' | 'adjustment' | 'reversal';
  points_delta: number;
  balance_after: number;
  source_domain: string;
  source_reference: string | null;
  description: string | null;
  created_at: string;
};

export type RewardsSummary = {
  state: RewardsReadState;
  account: {
    status: 'foundation' | 'active' | 'frozen';
    pointsBalance: number;
    lifetimeEarned: number;
    lifetimeReversed: number;
    updatedAt: string;
  } | null;
  ledger: RewardsLedgerEntry[];
  commercialStatus: 'inactive';
};

type RewardsPayload = {
  ok?: boolean;
  userId?: string;
  program?: { commercialStatus?: string; earningActive?: boolean; redemptionActive?: boolean; transfersActive?: boolean; referralsActive?: boolean; tokenConversionActive?: boolean; monetaryValue?: boolean };
  account?: {
    user_id?: string;
    status?: 'foundation' | 'active' | 'frozen';
    points_balance?: number;
    lifetime_earned?: number;
    lifetime_reversed?: number;
    updated_at?: string;
  };
  ledger?: RewardsLedgerEntry[];
};

function safePoints(value: unknown, signed = false): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && (signed || value >= 0);
}

export function parseRewardsSummary(value: unknown, owner: string): RewardsSummary | null {
  if (!owner || !value || typeof value !== 'object') return null;
  const payload = value as RewardsPayload;
  const account = payload.account;
  if (payload.ok !== true || payload.userId !== owner || account?.user_id !== owner
    || payload.program?.commercialStatus !== 'inactive'
    || [payload.program.earningActive, payload.program.redemptionActive, payload.program.transfersActive,
      payload.program.referralsActive, payload.program.tokenConversionActive, payload.program.monetaryValue].some(flag => flag !== false)
    || !account.status || !['foundation', 'active', 'frozen'].includes(account.status)
    || !safePoints(account.points_balance) || !safePoints(account.lifetime_earned) || !safePoints(account.lifetime_reversed)
    || typeof account.updated_at !== 'string' || !Number.isFinite(Date.parse(account.updated_at))
    || !Array.isArray(payload.ledger) || payload.ledger.length > 50
    || !payload.ledger.every(entry => entry && typeof entry.id === 'string'
      && ['earn', 'adjustment', 'reversal'].includes(entry.entry_type)
      && safePoints(entry.points_delta, true) && safePoints(entry.balance_after)
      && typeof entry.source_domain === 'string'
      && (entry.source_reference === null || typeof entry.source_reference === 'string')
      && (entry.description === null || typeof entry.description === 'string')
      && typeof entry.created_at === 'string' && Number.isFinite(Date.parse(entry.created_at)))) return null;
  return {
    state: 'ready',
    account: { status: account.status, pointsBalance: account.points_balance, lifetimeEarned: account.lifetime_earned,
      lifetimeReversed: account.lifetime_reversed, updatedAt: account.updated_at },
    ledger: payload.ledger,
    commercialStatus: 'inactive',
  };
}

