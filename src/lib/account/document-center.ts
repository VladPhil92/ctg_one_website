export type DocumentKind = 'payment_proof' | 'payment_receipt' | 'contract_reference';

export type AccountDocument = {
  id: string;
  orderId: string;
  kind: DocumentKind;
  date: string;
  status: string;
  reference: string | null;
};

export function isDocumentKind(value: string): value is DocumentKind {
  return ['payment_proof', 'payment_receipt', 'contract_reference'].includes(value);
}

export function isOwnedProofPath(path: string | null, userId: string, orderId: string, sha: string | null) {
  if (!path || !sha || !/^[a-f0-9]{64}$/.test(sha)) return false;
  const prefix = `${userId}/investment-orders/${orderId}/${sha}.`;
  return path.startsWith(prefix) && ['jpg', 'png', 'webp', 'pdf'].includes(path.slice(prefix.length));
}

export type DocumentOrder = {
  id: string;
  status: string;
  created_at: string;
  payment_submitted_at: string | null;
  payment_proof_storage_path: string | null;
  payment_proof_sha256: string | null;
  contract_reference: string | null;
  contract_activated_at: string | null;
};
export type DocumentReceipt = { order_id: string; reconciled_at: string };

export function buildAccountDocuments(orders: DocumentOrder[], receipts: DocumentReceipt[], userId: string): AccountDocument[] {
  const receiptByOrder = new Map(receipts.map(receipt => [receipt.order_id, receipt]));
  const documents: AccountDocument[] = [];
  for (const order of orders) {
    const add = (kind: DocumentKind, date: string, reference: string | null = null) =>
      documents.push({ id: `${kind}:${order.id}`, orderId: order.id, kind, date, status: order.status, reference });
    if (order.payment_submitted_at && isOwnedProofPath(order.payment_proof_storage_path, userId, order.id, order.payment_proof_sha256)) {
      add('payment_proof', order.payment_submitted_at);
    }
    const receipt = receiptByOrder.get(order.id);
    if (receipt) add('payment_receipt', receipt.reconciled_at);
    if (order.contract_reference && order.contract_activated_at && order.status === 'ALLOCATED') {
      add('contract_reference', order.contract_activated_at, order.contract_reference);
    }
  }
  return documents.sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || a.id.localeCompare(b.id));
}
