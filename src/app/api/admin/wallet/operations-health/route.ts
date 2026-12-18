import { identityRecoveryReviewer, recoveryJson } from '@/lib/auth/identity-recovery';
import { getWalletOperationsDashboard } from '@/lib/wallet/operations-dashboard';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!await identityRecoveryReviewer()) return recoveryJson({ error: 'ACCESS_DENIED' }, 403);
  try {
    return recoveryJson(await getWalletOperationsDashboard());
  } catch {
    return recoveryJson({ error: 'WALLET_OPERATIONS_UNAVAILABLE' }, 503);
  }
}
