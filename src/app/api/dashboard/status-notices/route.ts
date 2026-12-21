import { NextResponse } from 'next/server';
import { createAdminClient, createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { buildStatusNotices } from '@/lib/investment/status-notices';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});

// Solo lectura. Toda consulta se limita al usuario autenticado; no escribe ni envía correos.
export async function GET(request: Request) {
  if (!isSupabaseConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    const admin = createAdminClient();
    const [interests, loans] = await Promise.all([
      admin.from('investment_interest_requests').select('id, offering_label, status, updated_at')
        .eq('user_id', auth.user.id).order('updated_at', { ascending: false }).limit(20),
      admin.from('pisao_loans').select('id, amount_cop, status, payment_reference, created_at, updated_at, proof_submitted_at, confirmed_at')
        .eq('user_id', auth.user.id).order('created_at', { ascending: false }).limit(20),
    ]);
    if (interests.error || loans.error) return json({ error: 'UNAVAILABLE' }, 503);
    const activeIds = (loans.data ?? []).filter(l => l.status === 'ACTIVE' || l.status === 'COMPLETED').map(l => l.id);
    const inst = activeIds.length
      ? await admin.from('pisao_loan_installments').select('loan_id, month_no, status, paid_at').in('loan_id', activeIds).eq('status', 'PAID')
      : { data: [], error: null };
    if (inst.error) return json({ error: 'UNAVAILABLE' }, 503);
    return json({
      ownerId: auth.user.id,
      notices: buildStatusNotices({ interests: interests.data ?? [], loans: loans.data ?? [], installments: inst.data ?? [] }),
    });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}
