export function walletOperationsThresholds(env) {
  const bounded = (raw, fallback) => {
    const n = Number(raw);
    return raw && Number.isSafeInteger(n) && n >= 300 && n <= 86400 ? n : fallback;
  };
  return {
    authorizedStuckAfterSeconds: bounded(env.WALLET_OPERATIONS_AUTHORIZED_STUCK_AFTER_SECONDS, 600),
    failedLookbackSeconds: bounded(env.WALLET_OPERATIONS_FAILED_LOOKBACK_SECONDS, 86400),
  };
}

export function summarizeWalletOperations(counts, configuration) {
  for (const key of ['criticalOpen', 'reconciliationOpen', 'authorizedStuck', 'recentFailed']) {
    if (!Number.isSafeInteger(counts[key]) || counts[key] < 0) throw new Error('INVALID_WALLET_COUNT');
  }
  if (counts.criticalOpen > 0) return 'critical';
  if (counts.reconciliationOpen || counts.authorizedStuck || counts.recentFailed ||
      !configuration.workerSecretPresent || !configuration.polygonRpcConfigured) return 'warning';
  return 'healthy';
}
