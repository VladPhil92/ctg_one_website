export type BridgeSettings = { endpoint: string; origin: string; name: string; privacyUrl: string; secret: string };
export type ReleaseState = 'disabled' | 'incomplete' | 'approval_required' | 'invalid_approval' | 'expired' | 'ready';
export function bridgeSettings(env: NodeJS.ProcessEnv): BridgeSettings | null;
export function bridgeConfigDigest(config: BridgeSettings): string;
export function signRelease(config: BridgeSettings, key: string, evidenceDigest: string, issued: number, expires: number): string;
export function evaluateRelease(env: NodeJS.ProcessEnv, now?: number): { state: ReleaseState; config: BridgeSettings | null; expiresAt?: number };

