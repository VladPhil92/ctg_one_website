import 'server-only';
import { createAdminClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { summarizeWalletOperations, walletOperationsThresholds, type WalletOperationsSnapshot } from './operations-dashboard-policy.mjs';

export async function getWalletOperationsDashboard(): Promise<WalletOperationsSnapshot> {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('WALLET_UNAVAILABLE');
  const now = Date.now();
  const thresholds = walletOperationsThresholds(process.env);
  const configuration = {
    workerSecretPresent: (process.env.WALLET_CHAIN_RECONCILIATION_WORKER_SECRET?.trim().length ?? 0) >= 32,
    polygonRpcConfigured: Boolean(process.env.POLYGON_RPC_URL?.trim()),
  };
  const admin = createAdminClient();
  const intents = () => admin.from('wallet_intents_v2').select('id', { count: 'exact', head: true })
    .eq('intent_type', 'crypto_send').eq('rail', 'polygon').eq('chain_id', 137);
  const alerts = () => admin.from('wallet_chain_operational_alerts_v1')
    .select('intent_id', { count: 'exact', head: true }).eq('state', 'open');
  const results = await Promise.all([
    alerts().in('alert_kind', ['submission_stuck', 'confirmation_stuck']),
    alerts().eq('alert_kind', 'reconciliation_stuck'),
    intents().eq('status', 'authorized').lte('authorized_at', new Date(now - thresholds.authorizedStuckAfterSeconds * 1000).toISOString()),
    intents().eq('status', 'failed').gte('updated_at', new Date(now - thresholds.failedLookbackSeconds * 1000).toISOString()),
  ]);
  if (results.some(result => result.error || result.count === null)) throw new Error('WALLET_READ_FAILED');
  const counts = {
    criticalOpen: results[0].count!,
    reconciliationOpen: results[1].count!,
    authorizedStuck: results[2].count!,
    recentFailed: results[3].count!,
  };
  return { observedAt: new Date(now).toISOString(), thresholds, configuration, counts,
    severity: summarizeWalletOperations(counts, configuration) };
}
