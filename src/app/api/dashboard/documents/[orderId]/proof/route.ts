import { NextResponse } from 'next/server';
import { createAuthenticatedRequestContext, isSupabaseConfigured } from '@/lib/supabase/server';
import { isOwnedProofPath } from '@/lib/account/document-center';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const fail = (status: number) => NextResponse.json({ error: status === 401 ? 'UNAUTHENTICATED' : status === 404 ? 'NOT_FOUND' : 'UNAVAILABLE' }, { status, headers });

export async function GET(request: Request, context: { params: Promise<{ orderId: string }> }) {
  if (!isSupabaseConfigured) return fail(503);
  const { orderId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) return fail(404);
  try {
    const auth = await createAuthenticatedRequestContext(request);
    if (!auth) return fail(401);
    const { supabase, user } = auth;
    const { data, error } = await supabase.from('investment_orders')
      .select('payment_proof_storage_path,payment_proof_sha256,payment_submitted_at')
      .eq('id', orderId).eq('participant_user_id', user.id).maybeSingle();
    if (error) return fail(503);
    if (!data?.payment_submitted_at || !isOwnedProofPath(data.payment_proof_storage_path, user.id, orderId, data.payment_proof_sha256)) return fail(404);
    const signed = await supabase.storage.from('payment-proofs').createSignedUrl(data.payment_proof_storage_path, 60);
    if (signed.error || !signed.data?.signedUrl) return fail(503);
    return NextResponse.redirect(signed.data.signedUrl, { status: 303, headers });
  } catch { return fail(503); }
}
