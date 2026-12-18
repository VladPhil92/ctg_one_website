import { z } from 'zod';

const amount = z.number().int().min(0).max(9_000_000_000_000);
export const observationInput = z.object({
  equity_cop: amount.refine(value => value > 0),
  reported_principal_cop: amount,
  creditor_count: z.number().int().min(0).max(1_000_000).nullable(),
  obligation_count: z.number().int().min(0).max(1_000_000),
  observed_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
    const date = new Date(value + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }),
  evidence_reference: z.string().trim().max(500).nullable().optional(),
}).strict().refine(value => value.creditor_count === null || value.creditor_count <= value.obligation_count, {
  message: 'El número de acreedores no puede superar el de obligaciones registradas.',
});

export type FinancingObservation = {
  id: string;
  equity_cop: number;
  reported_principal_cop: number;
  creditor_count: number | null;
  obligation_count: number;
  observed_on: string;
  recorded_at: string;
  evidence_reference: string | null;
  source: 'admin_entry' | 'owner_report';
  review_status: 'pending_legal_review';
};

export function observationRatio(equity: number, principal: number): number | null {
  return Number.isFinite(equity) && equity > 0 && Number.isFinite(principal) && principal >= 0
    ? principal / equity * 100 : null;
}
