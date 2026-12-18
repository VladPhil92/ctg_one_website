export type WalletOperationsCounts = {
  criticalOpen: number;
  reconciliationOpen: number;
  authorizedStuck: number;
  recentFailed: number;
};
export type WalletOperationsConfiguration = {
  workerSecretPresent: boolean;
  polygonRpcConfigured: boolean;
};
export type WalletOperationsThresholds = {
  authorizedStuckAfterSeconds: number;
  failedLookbackSeconds: number;
};
export type WalletOperationsSnapshot = {
  observedAt: string;
  severity: 'healthy' | 'warning' | 'critical';
  counts: WalletOperationsCounts;
  configuration: WalletOperationsConfiguration;
  thresholds: WalletOperationsThresholds;
};
export function walletOperationsThresholds(env: Record<string, string | undefined>): WalletOperationsThresholds;
export function summarizeWalletOperations(counts: WalletOperationsCounts, configuration: WalletOperationsConfiguration): WalletOperationsSnapshot['severity'];
