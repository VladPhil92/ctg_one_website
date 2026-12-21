// F02B.4 synthetic settlement statement protocol. No runtime/network use.
import { createHash, verify } from 'node:crypto';
const headerKeys=['version','provider','program','batchId','currency','scope','records','totals'];
const lineKeys=['eventId','authorizationRef','kind','amountCents','originalEventId'];
const safeId=x=>typeof x==='string' && /^[a-z0-9_.:-]{1,128}$/.test(x) && !/\s/.test(x);
const exact=(x,keys)=>x && typeof x==='object' && !Array.isArray(x) &&
  Object.keys(x).length===keys.length && keys.every(k=>Object.hasOwn(x,k));
const fail=code=>{throw new Error(code);};
const amount=x=>Number.isSafeInteger(x)&&x>0;
export function verifySyntheticStatement(raw,signature,publicKey){
  if (!Buffer.isBuffer(raw)||raw.length<1||raw.length>262144||
      !Buffer.isBuffer(signature)||signature.length!==64||
      publicKey?.type!=='public'||publicKey.asymmetricKeyType!=='ed25519') fail('STATEMENT_INVALID_ENVELOPE');
  // Separate signing domain and asymmetric key from the event webhook protocol.
  if(!verify(null,Buffer.concat([Buffer.from('CTG-SYNTHETIC-STATEMENT-V1\0'),raw]),publicKey,signature))
    fail('STATEMENT_BAD_SIGNATURE');
  let parsed;
  try{parsed=JSON.parse(raw.toString('utf8'));}catch{fail('STATEMENT_INVALID_BODY');}
  if(!exact(parsed,headerKeys)||parsed.version!==1||parsed.provider!=='ctg-test-issuer'||
      parsed.program!=='test-program-01'||!safeId(parsed.batchId)||parsed.currency!=='COP'||
      !Array.isArray(parsed.scope)||parsed.scope.length<1||parsed.scope.length>100||
      !Array.isArray(parsed.records)||parsed.records.length>1000||
      !exact(parsed.totals,['captureCents','refundCents'])) fail('STATEMENT_INVALID_BODY');
  const scope=new Set(parsed.scope);
  if(scope.size!==parsed.scope.length||parsed.scope.some(x=>!safeId(x))) fail('STATEMENT_INVALID_SCOPE');
  const eventIds=new Set();
  let capture=0n,refund=0n;
  const records=parsed.records.map(row=>{
    if(!exact(row,lineKeys)||!safeId(row.eventId)||!scope.has(row.authorizationRef)||
      !['capture','refund'].includes(row.kind)||!amount(row.amountCents)||
      (row.kind==='refund'?!safeId(row.originalEventId):row.originalEventId!==null)||
      eventIds.has(row.eventId)) fail('STATEMENT_INVALID_LINE');
    eventIds.add(row.eventId);
    if(row.kind==='capture')capture+=BigInt(row.amountCents);else refund+=BigInt(row.amountCents);
    return Object.freeze(Object.fromEntries(lineKeys.map(k=>[k,row[k]])));
  });
  const totals=Object.freeze({captureCents:String(capture),refundCents:String(refund)});
  if(parsed.totals.captureCents!==totals.captureCents||parsed.totals.refundCents!==totals.refundCents)
    fail('STATEMENT_TOTAL_MISMATCH');
  const statement={version:1,provider:parsed.provider,program:parsed.program,batchId:parsed.batchId,
    currency:'COP',scope:Object.freeze([...parsed.scope]),records:Object.freeze(records),totals};
  if(!raw.equals(Buffer.from(JSON.stringify(statement),'utf8')))fail('STATEMENT_NON_CANONICAL');
  return Object.freeze({...statement,bodyDigest:createHash('sha256').update(raw).digest('hex')});
}
