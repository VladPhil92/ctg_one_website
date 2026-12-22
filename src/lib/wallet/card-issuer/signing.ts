import { createHmac, timingSafeEqual } from 'node:crypto';
import { CardIssuerError } from './types.ts';

export const DEFAULT_SIGNATURE_TOLERANCE_SECONDS = 300;

/** Domain-separated HMAC-SHA256 over `card-issuer.v1.<timestamp>.<body>`; hex encoded. */
export function signCardIssuerPayload(secret: string, timestampSeconds: number, rawBody: string): string {
  if (!secret || secret.length < 16) throw new CardIssuerError('SECRET_INVALID');
  return createHmac('sha256', secret).update(`card-issuer.v1.${timestampSeconds}.${rawBody}`).digest('hex');
}

/** Constant-time verification with a replay window. Throws CardIssuerError('SIGNATURE_INVALID'|'SIGNATURE_STALE'). */
export function verifyCardIssuerSignature(options: {
  secret: string;
  rawBody: string;
  timestampSeconds: number;
  signature: string;
  nowSeconds: number;
  toleranceSeconds?: number;
}): void {
  const tolerance = options.toleranceSeconds ?? DEFAULT_SIGNATURE_TOLERANCE_SECONDS;
  if (!Number.isInteger(options.timestampSeconds)) throw new CardIssuerError('SIGNATURE_INVALID');
  if (Math.abs(options.nowSeconds - options.timestampSeconds) > tolerance) throw new CardIssuerError('SIGNATURE_STALE');
  const expected = Buffer.from(signCardIssuerPayload(options.secret, options.timestampSeconds, options.rawBody), 'hex');
  const given = /^[0-9a-f]{64}$/.test(options.signature) ? Buffer.from(options.signature, 'hex') : null;
  if (!given || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new CardIssuerError('SIGNATURE_INVALID');
  }
}
