import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/account-security';
import { adminJson as json, requireSuperAdmin } from '@/lib/investment/pisao-admin-auth';

export const dynamic = 'force-dynamic';

// Revisión del tope de usura cuota a cuota en mutuos ya firmados (concepto jurídico, punto 5.4).
// Solo DETECTA: ninguna ruta de aquí modifica cuotas, mutuos ni cobra nada.
export async function GET() {
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const [review, latestCert, active] = await Promise.all([
    ctx.admin.from('pisao_usury_reviews').select('*').order('seq', { ascending: false }).limit(1).maybeSingle(),
    ctx.admin.from('pisao_rate_certifications').select('seq').order('seq', { ascending: false }).limit(1).maybeSingle(),
    ctx.admin.from('pisao_loans').select('id', { count: 'exact', head: true }).in('status', ['ACTIVE', 'COMPLETED']),
  ]);
  if (review.error || latestCert.error || active.error) return json({ error: 'READ_FAILED' }, 503);
  const last = review.data;
  let findings: unknown[] = [];
  if (last && last.installments_with_excess > 0) {
    const res = await ctx.admin.from('pisao_usury_findings')
      .select('loan_id, month_no, period_end, installment_status, ceiling_bp, opening_balance_cop, agreed_interest_cop, allowed_interest_cop, excess_cop, action')
      .eq('review_seq', last.seq).order('loan_id').order('month_no').limit(300);
    if (res.error) return json({ error: 'READ_FAILED' }, 503);
    findings = res.data ?? [];
  }
  const activeLoans = active.count ?? 0;
  // STALE: se registró una certificación después de la última revisión (p. ej. la revisión automática falló).
  const state = !last ? (activeLoans > 0 ? 'NEVER_RUN' : 'NO_ACTIVE_LOANS')
    : (latestCert.data && Number(last.certification_seq ?? 0) < Number(latestCert.data.seq)) ? 'STALE'
    : last.installments_with_excess > 0 ? 'EXCESS' : 'CLEAN';
  return json({ state, activeLoans, review: last, findings });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: 'INVALID_ORIGIN' }, 403);
  const ctx = await requireSuperAdmin();
  if (ctx instanceof NextResponse) return ctx;
  const { data, error } = await ctx.admin.rpc('run_pisao_usury_review_server', { p_actor_user_id: ctx.userId });
  if (error) return json({ error: error.message.includes('ADMIN_ACTOR_FORBIDDEN') ? 'FORBIDDEN' : 'UNAVAILABLE' }, error.message.includes('ADMIN_ACTOR_FORBIDDEN') ? 403 : 503);
  return json({ ok: true, result: data });
}
