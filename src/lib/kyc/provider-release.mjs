import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const MAX_AGE = 30 * 86400;
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const hash = value => createHash('sha256').update(value).digest('hex');
const keyOk = value => typeof value === 'string' && Buffer.byteLength(value) >= 32;
function httpsUrl(value) {
  try {
    const url = new URL(value ?? '');
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash ? url : null;
  } catch { return null; }
}

export function bridgeSettings(env) {
  const endpoint = httpsUrl(env.KYC_BRIDGE_URL);
  const hosted = httpsUrl(env.KYC_BRIDGE_ALLOWED_ORIGIN);
  const privacy = httpsUrl(env.KYC_BRIDGE_PRIVACY_URL);
  const name = env.KYC_BRIDGE_NAME?.trim();
  const secret = env.KYC_BRIDGE_SECRET;
  if (!endpoint || !hosted || hosted.pathname !== '/' || hosted.search || !privacy ||
      !name || name.length > 120 || !keyOk(secret)) return null;
  return { endpoint: endpoint.href, origin: hosted.origin, name, privacyUrl: privacy.href, secret };
}

export function bridgeConfigDigest(config) {
  return hash(JSON.stringify([config.endpoint, config.origin, config.name, config.privacyUrl, hash(config.secret)]));
}

function mac(key, encoded) {
  return createHmac('sha256', key).update('ctg-kyc-release-v1.' + encoded).digest('hex');
}

// Called by the offline approval utility after an operator reviews the evidence.
export function signRelease(config, key, evidenceDigest, issued, expires) {
  if (!config || !keyOk(key) || key === config.secret || !hex(evidenceDigest) ||
      !Number.isSafeInteger(issued) || !Number.isSafeInteger(expires) ||
      expires <= issued || expires - issued > MAX_AGE) throw new Error('INVALID_RELEASE');
  const payload = { v: 1, scope: 'production', config_digest: bridgeConfigDigest(config),
    evidence_sha256: evidenceDigest, issued_at: issued, expires_at: expires };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return encoded + '.' + mac(key, encoded);
}

export function evaluateRelease(env, now = Math.floor(Date.now() / 1000)) {
  if (env.KYC_BRIDGE_ENABLED !== 'true') return { state: 'disabled', config: null };
  const config = bridgeSettings(env);
  const key = env.KYC_BRIDGE_RELEASE_SECRET;
  if (!config || !keyOk(key) || key === config.secret) return { state: 'incomplete', config: null };
  const token = env.KYC_BRIDGE_RELEASE_TOKEN;
  if (!token) return { state: 'approval_required', config: null };
  if (typeof token !== 'string' || token.length > 2048) return { state: 'invalid_approval', config: null };
  const parts = token.split('.');
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !hex(parts[1]))
    return { state: 'invalid_approval', config: null };
  if (!timingSafeEqual(Buffer.from(mac(key, parts[0]), 'hex'), Buffer.from(parts[1], 'hex')))
    return { state: 'invalid_approval', config: null };
  let p;
  try { p = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); }
  catch { return { state: 'invalid_approval', config: null }; }
  if (!p || p.v !== 1 || p.scope !== 'production' || !hex(p.evidence_sha256) ||
      p.config_digest !== bridgeConfigDigest(config) || !Number.isSafeInteger(p.issued_at) ||
      !Number.isSafeInteger(p.expires_at) || p.expires_at <= p.issued_at ||
      p.expires_at - p.issued_at > MAX_AGE || p.issued_at > now)
    return { state: 'invalid_approval', config: null };
  if (p.expires_at <= now) return { state: 'expired', config: null };
  return { state: 'ready', config, expiresAt: p.expires_at };
}

