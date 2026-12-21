import 'server-only';
import { createAdminClient } from '@/lib/supabase/server';
import { buildPisaoPortfolio } from './financial-snapshot';

// Called only with an authenticated, server-derived owner. No client-provided owner or loan identifiers.
export async function readPisaoPortfolio(ownerId: string) {
  try {
    if (!ownerId) return null;
    const db = createAdminClient();
    const loans = await db.from('pisao_loans')
      .select('id,user_id,payment_reference,status,term_months,amount_cop,received_amount_cop,confirmed_at', { count: 'exact' })
      .eq('user_id', ownerId).in('status', ['ACTIVE','COMPLETED']).order('id').limit(501);
    if (loans.error || !loans.data || loans.count !== loans.data.length || loans.data.length > 500 ||
        loans.data.some(l => l.user_id !== ownerId)) return null;
    const installments = [];
    for (let offset=0; offset<loans.data.length; offset+=20) {
      const ids = loans.data.slice(offset,offset+20).map(l => l.id);
      const rows = await db.from('pisao_loan_installments')
        .select('loan_id,month_no,due_date,interest_cop,principal_cop,status,paid_at', { count: 'exact' })
        .in('loan_id', ids).order('loan_id').order('month_no').limit(721);
      if (rows.error || !rows.data || rows.count !== rows.data.length || rows.data.length > 720) return null;
      installments.push(...rows.data);
    }
    return buildPisaoPortfolio(loans.data, installments, ownerId);
  } catch { return null; }
}
