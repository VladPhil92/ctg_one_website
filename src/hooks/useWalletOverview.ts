'use client';

import { useAuth } from '@/contexts/AuthContext';
import { parseWalletOverview } from '@/lib/wallet/domain';
import { useOwnerScopedRead } from './useOwnerScopedRead';

export function useWalletOverview() {
  const { userId, isAuthenticated, isLoading } = useAuth();
  return useOwnerScopedRead(isAuthenticated && !isLoading ? userId : null, '/api/wallet/overview', parseWalletOverview);
}
