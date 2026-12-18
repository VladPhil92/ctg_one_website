export function signProviderMessage(secret: string, timestamp: string, body: string | Uint8Array): string;
export function verifyProviderMessage(secret: string, timestamp: string | null, signature: string | null, body: string | Uint8Array, now?: number): boolean;

