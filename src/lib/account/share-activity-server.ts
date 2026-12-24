import { createAdminClient } from '@/lib/supabase/server';
import { eventsFromSharePurchases, type ActivityEvent, type SharePurchaseActivityRow } from './activity-center';

/**
 * Solo lectura, limitada al usuario indicado. `share_purchases` no tiene acceso desde navegadores,
 * por eso se lee aquí con el servicio. Devuelve null si la consulta falla (fail closed).
 */
export async function readShareActivity(userId: string, limit = 10): Promise<ActivityEvent[] | null> {
  const { data, error } = await createAdminClient().from('share_purchases')
    .select('id, offering_id, status, expires_at, updated_at, created_at')
    .eq('user_id', userId).order('updated_at', { ascending: false }).limit(limit);
  return error ? null : eventsFromSharePurchases((data ?? []) as SharePurchaseActivityRow[]);
}
