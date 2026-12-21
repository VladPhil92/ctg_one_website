// Synthetic protocol only. Do not use for a real issuer or payment HTTP route.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
const fields=['version','provider','program','authorizationRef','cardRef','currency','amountCents','expiresAt'];
const fail=code=>{throw new Error(code);};
export function verifyTestAuthorization({rawBody,timestamp,signature},{key,nowSeconds}){
  if(!Buffer.isBuffer(key)||key.length<32||!Number.isSafeInteger(nowSeconds))fail('AUTH8_BAD_CONFIG');
  if(!Buffer.isBuffer(rawBody)||rawBody.length<1||rawBody.length>2048||
    typeof timestamp!=='string'||!/^[1-9][0-9]{0,12}$/.test(timestamp)||
    typeof signature!=='string'||!/^[0-9a-f]{64}$/.test(signature))fail('AUTH8_BAD_ENVELOPE');
  const sent=Number(timestamp);
  if(!Number.isSafeInteger(sent)||String(sent)!==timestamp||Math.abs(nowSeconds-sent)>300)fail('AUTH8_STALE_SIGNATURE');
  const mac=createHmac('sha256',key).update('ctg-test-authorization-v1.'+timestamp+'.','ascii').update(rawBody).digest();
  if(!timingSafeEqual(mac,Buffer.from(signature,'hex')))fail('AUTH8_BAD_SIGNATURE');
  let payload;try{payload=JSON.parse(rawBody.toString('utf8'));}catch{fail('AUTH8_BAD_PAYLOAD');}
  if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).length!==fields.length||
    fields.some(k=>!Object.hasOwn(payload,k)))fail('AUTH8_BAD_PAYLOAD');
  const request=Object.fromEntries(fields.map(k=>[k,payload[k]]));
  if(!rawBody.equals(Buffer.from(JSON.stringify(request),'utf8')))fail('AUTH8_NON_CANONICAL');
  if(request.version!==1||request.provider!=='ctg-test-issuer'||request.program!=='test-program-01'||
    typeof request.authorizationRef!=='string'||!/^auth8-[a-z0-9_.:-]{1,74}$/.test(request.authorizationRef)||
    typeof request.cardRef!=='string'||!/^test-card-[a-z0-9_-]{1,64}$/.test(request.cardRef)||
    request.currency!=='COP'||!Number.isSafeInteger(request.amountCents)||request.amountCents<=0||
    !Number.isSafeInteger(request.expiresAt)||request.expiresAt<=0||request.expiresAt>nowSeconds+300)fail('AUTH8_BAD_PAYLOAD');
  // An already elapsed business expiry is decided durably by SQL; signature
  // freshness and request expiry are distinct and an exact replay is immutable.
  return Object.freeze({...request,bodyDigest:createHash('sha256').update(rawBody).digest('hex')});
}
