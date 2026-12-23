import { createAdminClient } from '@/lib/supabase/server';
import { buildStatusNotices, type StatusNotice } from './status-notices';

/** Solo lectura, limitada al usuario indicado. Devuelve null si alguna consulta falla (fail closed). */
export async function readStatusNotices(userId: string): Promise<StatusNotice[] | null> {
  const admin = createAdminClient();
  const loanCols = 'id, amount_cop, status, payment_reference, created_at, updated_at, proof_submitted_at, confirmed_at';
  const [interests, recent, running] = await Promise.all([
    admin.from('investment_interest_requests').select('id, offering_label, status, updated_at')
      .eq('user_id', userId).order('updated_at', { ascending: false }).limit(20),
    admin.from('pisao_loans').select(loanCols).eq('user_id', userId).order('created_at', { ascending: false }).limit(20),
    // Los mutuos activos o completados se leen aparte: un mutuo antiguo no puede quedar fuera por tener solicitudes más nuevas.
    admin.from('pisao_loans').select(loanCols).eq('user_id', userId).in('status', ['ACTIVE', 'COMPLETED']).order('confirmed_at', { ascending: false }).limit(50),
  ]);
  if (interests.error || recent.error || running.error) return null;
  const loans = Array.from(new Map([...(recent.data ?? []), ...(running.data ?? [])].map(l => [l.id, l])).values());
  const activeIds = (running.data ?? []).map(l => l.id);
  const inst = activeIds.length
    ? await admin.from('pisao_loan_installments').select('loan_id, month_no, status, paid_at').in('loan_id', activeIds).eq('status', 'PAID')
    : { data: [], error: null };
  if (inst.error) return null;
  return buildStatusNotices({ interests: interests.data ?? [], loans, installments: inst.data ?? [] });
}
