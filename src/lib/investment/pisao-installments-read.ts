// PostgREST caps a response at 1,000 rows by default. A PISÁO schedule has up to 36 rows per loan, so a
// single `.in(loan_id, ...)` over many loans silently truncates schedules. Read in chunks of 20 loans (<= 720 rows).
type Row = { loan_id: string; month_no: number; due_date: string; interest_cop: number; principal_cop: number; status: string; paid_at: string | null };
type Admin = { from: (table: 'pisao_loan_installments') => { select: (cols: string) => { in: (col: string, ids: string[]) => { order: (col: string) => { limit: (n: number) => PromiseLike<{ data: unknown[] | null; error: unknown }> } } } } };

export async function readPisaoInstallments(admin: unknown, loanIds: string[]): Promise<{ data: Row[]; error: boolean }> {
  const out: Row[] = [];
  for (let offset = 0; offset < loanIds.length; offset += 20) {
    const res = await (admin as Admin).from('pisao_loan_installments')
      .select('loan_id, month_no, due_date, interest_cop, principal_cop, status, paid_at')
      .in('loan_id', loanIds.slice(offset, offset + 20)).order('month_no').limit(721);
    if (res.error || !res.data || res.data.length > 720) return { data: [], error: true };
    out.push(...(res.data as Row[]));
  }
  return { data: out, error: false };
}
