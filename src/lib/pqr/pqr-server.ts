import { clientIp } from '@/lib/security/client-ip';
import 'server-only';
import { createHash, randomInt } from 'node:crypto';

// No look-alike characters (0/O, 1/I): the code is typed by hand from an email or a screenshot.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function newAccessCode(): string {
  let out = '';
  for (let i = 0; i < 10; i += 1) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}
export const sha256Hex = (value: string) => createHash('sha256').update(value).digest('hex');

// Only a salted hash of the network address is kept (abuse control), never the address itself.
export function sourceHash(request: Request): string | null {
  const ip = clientIp(request);
  if (!ip) return null;
  return sha256Hex(`pqr-source:${process.env.PQR_SOURCE_SALT ?? 'ctgone'}:${ip}`);
}
