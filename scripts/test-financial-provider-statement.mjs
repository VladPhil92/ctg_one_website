import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { verifySyntheticStatement } from './lib/financial-provider-statement.mjs';
export function statementSigner(){
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  const make=(batchId,scope,records)=>({version:1,provider:'ctg-test-issuer',program:'test-program-01',
    batchId,currency:'COP',scope,records,totals:{
      captureCents:String(records.filter(r=>r.kind==='capture').reduce((n,r)=>n+BigInt(r.amountCents),0n)),
      refundCents:String(records.filter(r=>r.kind==='refund').reduce((n,r)=>n+BigInt(r.amountCents),0n))}});
  const signRaw=raw=>sign(null,Buffer.concat([Buffer.from('CTG-SYNTHETIC-STATEMENT-V1\0'),raw]),privateKey);
  const check=raw=>verifySyntheticStatement(raw,signRaw(raw),publicKey);
  const encode=body=>Buffer.from(JSON.stringify(body));
  return {make,signRaw,check,encode,verify:(raw,sig)=>verifySyntheticStatement(raw,sig,publicKey)};
}
const s=statementSigner();
const row={eventId:'capture-1',authorizationRef:'auth-1',kind:'capture',amountCents:500,originalEventId:null};
const body=s.make('batch-1',['auth-1'],[row]);
const wire=s.encode(body),signature=s.signRaw(wire);
assert.equal(s.verify(wire,signature).totals.captureCents,'500');
assert.throws(()=>s.verify(Buffer.from(wire.toString().replace('500','501')),signature),/STATEMENT_BAD_SIGNATURE/);
assert.throws(()=>statementSigner().verify(wire,signature),/STATEMENT_BAD_SIGNATURE/);
assert.throws(()=>s.check(s.encode({...body,totals:{captureCents:'499',refundCents:'0'}})),/STATEMENT_TOTAL_MISMATCH/);
assert.throws(()=>s.check(s.encode(s.make('batch-1',['auth-1'],[row,row]))),/STATEMENT_INVALID_LINE/);
assert.throws(()=>s.check(s.encode(s.make('batch-1',['auth-2'],[row]))),/STATEMENT_INVALID_LINE/);
assert.throws(()=>s.check(s.encode(s.make('batch-1',['auth-1','auth-1'],[row]))),/STATEMENT_INVALID_SCOPE/);
assert.throws(()=>s.check(s.encode({...body,currency:'USD'})),/STATEMENT_INVALID_BODY/);
assert.throws(()=>s.check(Buffer.from(wire.toString().replace('"version":1','"version":1,"version":1'))),/STATEMENT_NON_CANONICAL/);
assert.throws(()=>s.check(s.encode(s.make('batch-1',['auth-1'],[{...row,kind:'release'}]))),/STATEMENT_INVALID_LINE/);
assert.equal(s.check(s.encode(s.make('empty',['auth-1'],[]))).totals.captureCents,'0');
console.log('F02B.4 independently signed statement validation: PASS');
