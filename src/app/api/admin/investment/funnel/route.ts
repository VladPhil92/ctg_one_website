import { NextResponse } from 'next/server';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';
import { summarizeInvestmentFunnel } from '@/lib/investment/funnel-metrics';

export const dynamic = 'force-dynamic';
const PAGE = 1000;
const MAX_PAGES = 20;

async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[] | null> {
  const all: T[] = [];
  for (let i = 0; i < MAX_PAGES; i++) {
    const { data, error } = await page(i * PAGE, i * PAGE + PAGE - 1);
    if (error || !data) return null;
    all.push(...data);
    if (data.length < PAGE) return all;
  }
  return null; // más filas de las esperadas: fallar cerrado en vez de reportar cifras parciales
}

export async function GET() {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const [interests, loans] = await Promise.all([
    fetchAll<{ status: string; quoted_amount_cop: number | string | null; created_at: string }>((from, to) =>
      ctx.admin.from('investment_interest_requests').select('status, quoted_amount_cop, created_at').order('created_at').order('id').range(from, to)),
    fetchAll<{ status: string; amount_cop: number | string; created_at: string; proof_submitted_at: string | null; confirmed_at: string | null }>((from, to) =>
      ctx.admin.from('pisao_loans').select('status, amount_cop, created_at, proof_submitted_at, confirmed_at').order('created_at').order('id').range(from, to)),
  ]);
  if (!interests || !loans) return json({ error: 'READ_FAILED' }, 503);
  return json({ generatedAt: new Date().toISOString(), metrics: summarizeInvestmentFunnel(interests, loans, Date.now()) });
}
