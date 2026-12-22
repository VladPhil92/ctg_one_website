// Pure helpers (safe for client components) to flag PISÁO installments past their due date.
// due_date is a calendar date (Bogotá). An installment is overdue only the day AFTER its due date.
export const bogotaToday = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

export const isInstallmentOverdue = (inst: { due_date: string; status: string }, today: string = bogotaToday()): boolean =>
  inst.status !== 'PAID' && /^\d{4}-\d{2}-\d{2}$/.test(inst.due_date) && inst.due_date < today;

/** Whole calendar days between two YYYY-MM-DD dates (b - a). */
export const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
