import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { verifyTestAuthorization } from './lib/financial-card-authorization.mjs';

export function authorizationSigner(nowSeconds=Math.floor(Date.now()/1000)){
  const key=randomBytes(32);
  const base={version:1,provider:'ctg-test-issuer',program:'test-program-01',authorizationRef:'auth8-pure',cardRef:'test-card-fixture',currency:'COP',amountCents:100,expiresAt:nowSeconds+120};
  const signRaw=(rawBody,timestamp=String(nowSeconds),domain='ctg-test-authorization-v1.')=>({rawBody,timestamp,
    signature:createHmac('sha256',key).update(domain+timestamp+'.','ascii').update(rawBody).digest('hex')});
  const sign=overrides=>signRaw(Buffer.from(JSON.stringify({...base,...overrides}),'utf8'));
  const verify=(envelope,time=nowSeconds)=>verifyTestAuthorization(envelope,{key,nowSeconds:time});
  return {base,sign,signRaw,verify,nowSeconds};
}
const s=authorizationSigner(1800000000);
const envelope=s.sign({});
const actual=s.verify(envelope);
assert.equal(actual.amountCents,100);
assert.match(actual.bodyDigest,/^[0-9a-f]{64}$/);
assert.equal(s.verify(s.sign({expiresAt:s.nowSeconds-1})).expiresAt,s.nowSeconds-1);
assert.throws(()=>s.verify({...envelope,rawBody:Buffer.from('tampered')}),/AUTH8_BAD_SIGNATURE/);
assert.throws(()=>s.verify(envelope,s.nowSeconds+301),/AUTH8_STALE_SIGNATURE/);
assert.throws(()=>s.verify(s.signRaw(envelope.rawBody,String(s.nowSeconds),'wrong-domain.')),/AUTH8_BAD_SIGNATURE/);
for(const bad of [{amountCents:0},{amountCents:1.5},{amountCents:9007199254740992},{currency:'USD'},{cardRef:'4111111111111111'},
  {authorizationRef:'other'},{program:'foreign'},{ownerId:'spoofed'},{expiresAt:s.nowSeconds+301}]){
  assert.throws(()=>s.verify(s.sign(bad)),/AUTH8_BAD_PAYLOAD/);
}
const duplicate=Buffer.from(envelope.rawBody.toString('utf8').replace('"amountCents":100','"amountCents":99,"amountCents":100'));
assert.throws(()=>s.verify(s.signRaw(duplicate)),/AUTH8_NON_CANONICAL/);
console.log('CTG F02B.8 synthetic authorization signature and canonical payload: PASS');
