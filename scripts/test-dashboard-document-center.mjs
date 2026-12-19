import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/account/document-center.ts', import.meta.url), 'utf8');
const js = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { isOwnedProofPath, buildAccountDocuments, isDocumentKind } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const sha = 'a'.repeat(64);
const path = `user/investment-orders/order/${sha}.pdf`;
assert.equal(isOwnedProofPath(path, 'user', 'order', sha), true);
for (const candidate of [path.replace('user/', 'other/'), path.replace('/order/', '/other/'), path + '/extra', path.replace('.pdf', '.svg'), null]) {
  assert.equal(isOwnedProofPath(candidate, 'user', 'order', sha), false);
}
const order = {
  id: 'order', status: 'ALLOCATED', created_at: '2026-01-01',
  payment_submitted_at: '2026-01-02', payment_proof_storage_path: path,
  payment_proof_sha256: sha, contract_reference: 'CTG-INV-1', contract_activated_at: '2026-01-03',
};
const docs = buildAccountDocuments([order], [{ order_id: 'order', reconciled_at: '2026-01-03' }], 'user');
assert.deepEqual(docs.map(d => d.kind).sort(), ['contract_reference', 'payment_proof', 'payment_receipt']);
assert.equal(buildAccountDocuments([order], [], 'other').some(d => d.kind === 'payment_proof'), false);
assert.equal(buildAccountDocuments([{ ...order, status: 'REJECTED' }], [], 'user').some(d => d.kind === 'contract_reference'), false);
assert.equal(isDocumentKind('payment_proof'), true);
assert.equal(isDocumentKind('unknown'), false);
console.log('Dashboard document center contracts passed.');
