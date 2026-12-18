import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

export const recoveryCookie = 'ctg_recovery_proof';
function signature(payload: string): string | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return key ? createHmac('sha256', key).update('ctg-recovery-v1:' + payload).digest('hex') : null;
}
export function signRecovery(userId: string): string | null {
  const payload = userId + '.' + (Math.floor(Date.now() / 1000) + 600);
  const sig = signature(payload);
  return sig ? payload + '.' + sig : null;
}
export function validRecovery(value: string | undefined, userId: string): boolean {
  if (!value) return false;
  const parts = value.split('.');
  if (parts.length !== 3 || parts[0] !== userId || !/^\d+$/.test(parts[1]) || !/^[a-f0-9]{64}$/.test(parts[2])) return false;
  const expires = Number(parts[1]);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(expires) || expires <= now || expires > now + 600) return false;
  const expected = signature(parts[0] + '.' + parts[1]);
  return !!expected && timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(parts[2], 'hex'));
}
