import { createHmac, timingSafeEqual } from 'node:crypto';

export function signProviderMessage(secret, timestamp, body) {
  return createHmac('sha256', secret).update(timestamp + '.').update(body).digest('hex');
}

export function verifyProviderMessage(secret, timestamp, signature, body, now = Date.now()) {
  if (!/^\d{10}$/.test(timestamp ?? '') || !/^[a-f0-9]{64}$/.test(signature ?? '')) return false;
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300) return false;
  const expected = Buffer.from(signProviderMessage(secret, timestamp, body), 'hex');
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

