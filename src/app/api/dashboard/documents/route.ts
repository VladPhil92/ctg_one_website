import { NextResponse } from 'next/server';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { buildAccountDocuments, type DocumentOrder } from '@/lib/account/document-center';

export const dynamic = 'force-dynamic';
const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff' },
});
const PAGE_SIZE = 20;

export async function GET(request: Request) {
  if (!isSupabaseConfigured) return json({ error: 'UNAVAILABLE' }, 503);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth) return json({ error: 'UNAUTHENTICATED' }, 401);
    const raw = new URL(request.url).searchParams.get('page') ?? '0';
    if (!/^\d{1,4}$/.test(raw)) return json({ error: 'INVALID_PAGE' }, 400);
    const page = Number(raw);
    const { supabase, user } = auth;
    const result = await supabase.from('investment_orders')
      .select('id,status,created_at,payment_submitted_at,payment_proof_storage_path,payment_proof_sha256,contract_reference,contract_activated_at')
      .eq('participant_user_id', user.id)
      .order('created_at', { ascending: false }).order('id', { ascending: false })
      .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
    if (result.error) return json({ error: 'UNAVAILABLE' }, 503);
    const rows = (result.data ?? []) as DocumentOrder[];
    const hasMore = rows.length > PAGE_SIZE;
    const orders = rows.slice(0, PAGE_SIZE);
    let receipts: { order_id: string; reconciled_at: string }[] = [];
    if (orders.length) {
      const receiptResult = await supabase.from('investment_payment_receipts')
        .select('order_id,reconciled_at').eq('participant_user_id', user.id)
        .in('order_id', orders.map(order => order.id));
      if (receiptResult.error) return json({ error: 'UNAVAILABLE' }, 503);
      receipts = receiptResult.data ?? [];
    }
    return json({ ownerId: user.id, documents: buildAccountDocuments(orders, receipts, user.id), nextPage: hasMore ? page + 1 : null });
  } catch {
    return json({ error: 'UNAVAILABLE' }, 503);
  }
}
