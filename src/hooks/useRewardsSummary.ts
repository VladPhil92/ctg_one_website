'use client';

import { useAuth } from '@/contexts/AuthContext';
import { useOwnerScopedRead } from './useOwnerScopedRead';
import { parseRewardsSummary, type RewardsSummary } from '@/lib/account/rewards-read';
export type { RewardsLedgerEntry, RewardsSummary, RewardsReadState } from '@/lib/account/rewards-read';

const EMPTY: RewardsSummary = {
  state: 'loading',
  account: null,
  ledger: [],
  commercialStatus: 'inactive',
};

export function useRewardsSummary() {
  const { userId, isAuthenticated, isLoading } = useAuth();
  const { state, refresh } = useOwnerScopedRead(isAuthenticated && !isLoading ? userId : null, '/api/rewards/account', parseRewardsSummary);
  const summary: RewardsSummary = state.status === 'ready' ? state.data : { ...EMPTY, state: state.status };
  return { summary, refresh };
}
