import { randomBytes } from 'node:crypto';
import { isFinancingTerm, isValidFinancingAmount, type FinancingTerm } from './private-financing';
import { classifyProductiveLoan, type RateCertification } from './pisao-compliance';
import { renderPisaoMutuoContract, contractSha256, pendingContractFields, PISAO_MUTUO_CONTRACT_VERSION } from './pisao-mutuo-contract';

export const PISAO_LOAN_STATUS_LABEL = {
  AWAITING_PAYMENT: 'Esperando pago y comprobante',
  PAYMENT_SUBMITTED: 'Comprobante en revisión',
  ACTIVE: 'Activo',
  COMPLETED: 'Completado',
  REJECTED: 'Rechazado',
  EXPIRED: 'Vencido',
} as const;
export type PisaoLoanStatus = keyof typeof PISAO_LOAN_STATUS_LABEL;
export const isPisaoLoanStatus = (v: unknown): v is PisaoLoanStatus =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(PISAO_LOAN_STATUS_LABEL, v);

export function newPaymentReference(): string {
  return `PISAO-${randomBytes(4).toString('hex').toUpperCase()}`;
}

export function bogotaTimestamp(date: Date): string {
  const parts = new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(date);
  return `${parts} (UTC-5)`;
}

export function parseLoanSelection(body: unknown): { amount: number; term: FinancingTerm } | null {
  if (!body || typeof body !== 'object') return null;
  const { amount, term } = body as { amount?: unknown; term?: unknown };
  if (typeof amount !== 'number' || typeof term !== 'number') return null;
  return isValidFinancingAmount(amount) && isFinancingTerm(term) ? { amount, term } : null;
}

export function buildLoanContract(args: { fullName: string; email: string; amount: number; term: FinancingTerm; reference: string; acceptedAt: Date; certification: RateCertification | null }) {
  if (pendingContractFields().length > 0) return null;
  const classification = classifyProductiveLoan(args.amount, args.certification, args.term);
  if (!classification) return null;
  const text = renderPisaoMutuoContract({
    fullName: args.fullName, email: args.email, amountCop: args.amount, termMonths: args.term,
    acceptedAtIso: bogotaTimestamp(args.acceptedAt), reference: args.reference, classification,
  });
  return text ? { version: PISAO_MUTUO_CONTRACT_VERSION, text, sha256: contractSha256(text) } : null;
}
