import { NextResponse } from 'next/server';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { readStatusNotices } from '@/lib/investment/status-notices-server';
import { readShareActivity } from '@/lib/account/share-activity-server';
import { buildFinancialHistory } from '@/lib/account/financial-snapshot';
import { buildTopupClaims, type TopupClaimRow } from '@/lib/account/topup-claims';
import { isNotificationInbox } from '@/lib/account/notification-inbox';
import {
  eventsFromDocumentReminder, eventsFromFinancialHistory, eventsFromInbox, eventsFromStatusNotices, eventsFromTopups,
  mergeActivity, type ActivityEvent, type DocumentReminderInput,
} from '@/lib/account/activity-center';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});

// Solo lectura. Cada fuente falla por separado: si una no responde, el resto se muestra y `partial` avisa.
// Las consultas del usuario usan su propia sesión (RLS); el estado de solicitudes usa el lector acotado al usuario.
export async function GET(request: Request) {
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth || auth.transport !== 'cookie') return json({ error: 'UNAUTHENTICATED' }, 401);
    const { supabase, user } = auth;
    const asOf = new Date().toISOString();
    const N = 10;
    const settle = async (job: () => PromiseLike<ActivityEvent[] | null>): Promise<ActivityEvent[] | null> => {
      try { return await job(); } catch { return null; }
    };
    const sources = await Promise.all([
      settle(async () => process.env.SUPABASE_SERVICE_ROLE_KEY ? (await readStatusNotices(user.id).then(n => n && eventsFromStatusNotices(n))) : null),
      settle(async () => {
        const { data, error } = await supabase.rpc('dashboard_notification_inbox');
        const inbox = error || !data ? null : { ownerId: user.id, ...data };
        return isNotificationInbox(inbox, user.id) ? eventsFromInbox(inbox.items.slice(0, N)) : null;
      }),
      settle(async () => {
        const { data, error } = await supabase.from('wallet_topup_claims')
          .select('id,user_id,rail,amount_cents,external_reference,state,rejection_reason,created_at,verified_at,reconciled_at,rejected_at')
          .eq('user_id', user.id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(N);
        const view = error ? null : buildTopupClaims((data ?? []) as TopupClaimRow[], user.id);
        return view ? eventsFromTopups(view.claims) : null;
      }),
      settle(async () => {
        const [ledger, credits, allocations] = await Promise.all([
          supabase.from('wallet_ledger_activity_v2').select('id,user_id,status,currency,amount_cents,direction,occurred_at')
            .eq('user_id', user.id).eq('status', 'posted').order('occurred_at', { ascending: false }).order('id', { ascending: false }).limit(N),
          supabase.from('investment_ledger_entries').select('id,participant_user_id,entry_type,amount_cents,created_at')
            .eq('participant_user_id', user.id).eq('entry_type', 'SETTLEMENT_CREDIT').gt('amount_cents', 0)
            .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(N),
          supabase.from('investment_funding_allocations').select('id,participant_user_id,is_ctg_internal,capital_committed_cents,created_at,lot:investment_production_lots(beer_style)')
            .eq('participant_user_id', user.id).eq('is_ctg_internal', false)
            .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(N),
        ]);
        if (ledger.error || credits.error || allocations.error || !ledger.data || !credits.data || !allocations.data) return null;
        const history = buildFinancialHistory({ ledger: ledger.data, credits: credits.data, allocations: allocations.data, privateFinancing: [] }, user.id, asOf);
        return history ? eventsFromFinancialHistory(history.items, N) : null;
      }),
      // Participaciones en utilidades: la tabla no tiene acceso desde navegadores; el lector del servidor está acotado al usuario.
      settle(async () => process.env.SUPABASE_SERVICE_ROLE_KEY ? readShareActivity(user.id, N) : null),
      settle(async () => {
        const { data, error } = await supabase.rpc('my_account_validation_status');
        return error ? null : eventsFromDocumentReminder((data ?? null) as DocumentReminderInput | null, asOf);
      }),
    ]);
    const events = mergeActivity(sources.map(s => s ?? []));
    return json({ ownerId: user.id, asOf, events, partial: sources.some(s => s === null) });
  } catch { return json({ error: 'UNAVAILABLE' }, 503); }
}
