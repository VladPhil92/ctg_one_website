// F02B.3: synthetic provider envelope ONLY. No network, provider secrets or runtime imports.
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
const provider = 'ctg-test-issuer';
const program = 'test-program-01';
const fields = ['version','provider','program','eventId','authorizationRef','kind','currency','amountCents','originalEventId'];
const id = x => typeof x === 'string' && /^[a-z0-9_.:-]{1,128}$/.test(x) && !/\s/.test(x);
const fail = code => { throw new Error(code); };

export function verifySandboxEnvelope({ rawBody, timestamp, signature }, { key, nowSeconds }) {
  if (!Buffer.isBuffer(key) || key.length < 32 || !Number.isSafeInteger(nowSeconds)) fail('INVALID_VERIFIER_CONFIG');
  if (!Buffer.isBuffer(rawBody) || rawBody.length < 1 || rawBody.length > 4096 ||
      typeof timestamp !== 'string' || !/^[1-9][0-9]{0,12}$/.test(timestamp) ||
      typeof signature !== 'string' || !/^[0-9a-f]{64}$/.test(signature) || signature.length !== 64) fail('INVALID_ENVELOPE');
  const sent = Number(timestamp);
  if (!Number.isSafeInteger(sent) || String(sent)!==timestamp || Math.abs(nowSeconds-sent)>300) fail('STALE_ENVELOPE');
  const mac = createHmac('sha256',key).update(timestamp+'.','ascii').update(rawBody).digest();
  if (!timingSafeEqual(mac,Buffer.from(signature,'hex'))) fail('INVALID_SIGNATURE');
  let payload;
  try { payload=JSON.parse(rawBody.toString('utf8')); } catch { fail('INVALID_PAYLOAD'); }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      Object.keys(payload).length !== fields.length || fields.some(k=>!Object.hasOwn(payload,k))) fail('INVALID_PAYLOAD');
  const event = Object.fromEntries(fields.map(k=>[k,payload[k]]));
  // The synthetic wire format is deliberately canonical: no duplicate keys,
  // alternate encodings, extra fields (including account/owner data) or ambiguity.
  if (!rawBody.equals(Buffer.from(JSON.stringify(event),'utf8'))) fail('NON_CANONICAL_PAYLOAD');
  if (event.version !== 1 || event.provider !== provider || event.program !== program ||
      !id(event.eventId) || !id(event.authorizationRef) ||
      !['capture','release','refund','dispute'].includes(event.kind) || event.currency!=='COP' ||
      !Number.isSafeInteger(event.amountCents) || event.amountCents<=0 ||
      (['refund','dispute'].includes(event.kind) ? !id(event.originalEventId) : event.originalEventId!==null)) fail('INVALID_PAYLOAD');
  return Object.freeze({...event, bodyDigest:createHash('sha256').update(rawBody).digest('hex')});
}
