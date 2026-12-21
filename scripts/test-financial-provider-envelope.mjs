import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { verifySandboxEnvelope } from './lib/financial-provider-envelope.mjs';

export function syntheticSigner(nowSeconds = 1800000000) {
  const key = randomBytes(32);
  const base = {version:1,provider:'ctg-test-issuer',program:'test-program-01',eventId:'event-1',
    authorizationRef:'auth-1',kind:'capture',currency:'COP',amountCents:200,originalEventId:null};
  const signRaw = (rawBody,timestamp=String(nowSeconds)) => ({
    rawBody,timestamp,signature:createHmac('sha256',key).update(timestamp+'.','ascii').update(rawBody).digest('hex')
  });
  const sign = (overrides={}) => signRaw(Buffer.from(JSON.stringify({...base,...overrides})));
  const verify = envelope => verifySandboxEnvelope(envelope,{key,nowSeconds});
  return {sign, signRaw, verify};
}
const {sign,signRaw,verify}=syntheticSigner();
const original=sign();
assert.equal(verify(original).amountCents,200);
assert.equal(verify(original).bodyDigest,verify(sign()).bodyDigest);
assert.throws(()=>verify({...original,rawBody:Buffer.from(original.rawBody.toString().replace('200','201'))}),/INVALID_SIGNATURE/);
assert.throws(()=>verify({...original,signature:'00'.repeat(32)}),/INVALID_SIGNATURE/);
assert.throws(()=>verify({...original,signature:original.signature+'\n'}),/INVALID_ENVELOPE/);
assert.throws(()=>verify(signRaw(original.rawBody,'1799999699')), /STALE_ENVELOPE/);
assert.throws(()=>verify(signRaw(original.rawBody,'1800000301')), /STALE_ENVELOPE/);
assert.throws(()=>verify(signRaw(Buffer.from(' '.repeat(4097)))), /INVALID_ENVELOPE/);
assert.throws(()=>verify(signRaw(Buffer.from(original.rawBody.toString().replace('"version":1','"version":1,"version":1')))), /NON_CANONICAL/);
for(const overrides of [
  {provider:'real-issuer'},{program:'other'},{currency:'USD'},{amountCents:0},{amountCents:1.5},
  {amountCents:Number.MAX_SAFE_INTEGER+1},{ownerId:'unsafe'},{eventId:'bad\n'},{kind:'refund'},
  {kind:'capture',originalEventId:'extraneous'},{kind:'unknown'}
]) assert.throws(()=>verify(sign(overrides)),/INVALID_PAYLOAD/);
assert.equal(verify(sign({kind:'dispute',originalEventId:'cap-1'})).kind,'dispute');
console.log('F02B.3 signed synthetic envelope validation: PASS');
