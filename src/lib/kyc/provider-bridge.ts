import 'server-only';
import { signProviderMessage } from './provider-signature.mjs';

function secureUrl(value: string | undefined) {
  try {
    const url = new URL(value ?? '');
    if (url.protocol !== 'https:' || url.username || url.password || url.hash) return null;
    return url;
  } catch { return null; }
}

export function providerConfig() {
  if (process.env.KYC_BRIDGE_ENABLED !== 'true') return null;
  const endpoint = secureUrl(process.env.KYC_BRIDGE_URL);
  const hosted = secureUrl(process.env.KYC_BRIDGE_ALLOWED_ORIGIN);
  const secret = process.env.KYC_BRIDGE_SECRET;
  const name = process.env.KYC_BRIDGE_NAME?.trim();
  const privacy = secureUrl(process.env.KYC_BRIDGE_PRIVACY_URL);
  if (!endpoint || !hosted || hosted.pathname !== '/' || hosted.search || !name || name.length > 120 || !privacy || !secret || Buffer.byteLength(secret) < 32) return null;
  return { endpoint: endpoint.href, origin: hosted.origin, secret, name, privacyUrl: privacy.href };
}

export async function startProviderSession(config: NonNullable<ReturnType<typeof providerConfig>>, session: string) {
  const body = JSON.stringify({ session_id: session, document_types: ['CO_CC', 'PASSPORT'] });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const response = await fetch(config.endpoint, {
    method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000),
    headers: { 'Content-Type': 'application/json', 'X-CTG-Timestamp': timestamp,
      'X-CTG-Signature': signProviderMessage(config.secret, timestamp, body), 'Idempotency-Key': session },
    body,
  });
  if (!response.ok || !response.body) throw new Error('BRIDGE_UNAVAILABLE');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 4096) { await reader.cancel(); throw new Error('BRIDGE_RESPONSE_TOO_LARGE'); }
    chunks.push(value);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const url = secureUrl(data?.hosted_url);
  if (!url || url.origin !== config.origin || data.session_id !== session) throw new Error('BRIDGE_RESPONSE_INVALID');
  return url.href;
}

